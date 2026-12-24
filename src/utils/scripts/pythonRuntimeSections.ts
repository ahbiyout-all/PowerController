import { SCRIPT_METADATA, type ScriptTemplateContext } from './scriptShared';

export function buildPythonHeaderAndImports(ctx: ScriptTemplateContext): string {
  const { lang, isEn, safeName, appVersion } = ctx;
  return `# ==============================================================================
# ${safeName} v${appVersion} — ${isEn ? 'Standalone Windows Power Control & Timer Agent' : '윈도우 독립 실행형 전원 제어 및 자동 종료 에이전트'}
# ${isEn ? `Author/Copyright: ${SCRIPT_METADATA.author} | Company: ${SCRIPT_METADATA.companyEn} (${SCRIPT_METADATA.companyUrl})` : `개발자/저작권: ${SCRIPT_METADATA.author} | 소속회사: ${SCRIPT_METADATA.companyKo} (${SCRIPT_METADATA.companyUrl})`}
# ${isEn ? `GitHub: ${SCRIPT_METADATA.githubUrl} | Official Blog: ${SCRIPT_METADATA.blogUrl}` : `GitHub 저장소: ${SCRIPT_METADATA.githubUrl} | 공식 구글 블로그: ${SCRIPT_METADATA.blogUrl}`}
# ${isEn ? 'Auto-generated script with dynamically localized labels & comments (EN)' : '사용자 언어에 맞춰 레이블과 주석이 동적으로 생성된 스크립트 (KO)'}
# ==============================================================================

import os
import sys
import json
import locale
import ctypes
import datetime
import threading
import tkinter as tk
from tkinter import messagebox

# ${isEn ? 'Optional Windows registry integration for automatic launch on startup' : 'Windows 시작 시 자동 실행 등록을 위한 레지스트리 모듈 로드'}
try:
    import winreg
    WINDOWS_REG_AVAILABLE = True
except ImportError:
    WINDOWS_REG_AVAILABLE = False

# ${isEn ? 'Optional system tray support (install via: pip install pystray pillow)' : '시스템 트레이 백그라운드 상주 모듈 로드 (pip install pystray pillow)'}
try:
    import pystray
    from PIL import Image, ImageDraw
    P_TRAY_AVAILABLE = True
except ImportError:
    P_TRAY_AVAILABLE = False

# ${isEn ? 'Application runtime constants & theme color palette' : '애플리케이션 실행 상수 및 다크 테마 색상 팔레트'}
APP_VERSION = "${appVersion}"
CONFIG_FILE = "power_timer_presets.json"
DEFAULT_LANG = "${lang}"  # ${isEn ? 'Injected from active UI locale' : '현재 감지/선택된 기본 언어'}
DARK_BG = "#111827"
DARK_CARD = "#1f2937"
TEXT_COLOR = "#f3f4f6"
ACCENT_BLUE = "#3b82f6"
ACCENT_RED = "#ef4444"


def detect_system_language(fallback=DEFAULT_LANG):
    """${isEn ? 'Auto-detect OS UI language (Korean vs English) with configurable fallback.' : '운영체제 기본 UI 언어(한국어/영어)를 자동 감지합니다.'}"""
    env_lang = os.getenv("POWERCONTROLLER_LANG", "").strip().lower()
    if env_lang in ("ko", "en"):
        return env_lang

    # ${isEn ? 'Check Windows Kernel32 UI Language ID when running on Windows' : 'Windows 환경에서 Kernel32 UI 언어 ID 조회 (0x0412 = 한국어)'}
    if sys.platform == "win32":
        try:
            lang_id = ctypes.windll.kernel32.GetUserDefaultUILanguage()
            if (lang_id & 0xFF) == 0x12:  # LANG_KOREAN
                return "ko"
            if (lang_id & 0xFF) == 0x09:  # LANG_ENGLISH
                return "en"
        except Exception:
            pass

    # ${isEn ? 'Fallback to Python standard locale detection' : '표준 Python locale 모듈을 통한 로케일 폴백 감지'}
    try:
        sys_locale = (locale.getdefaultlocale()[0] or "").lower()
        if sys_locale.startswith("ko"):
            return "ko"
        if sys_locale.startswith("en"):
            return "en"
    except Exception:
        pass

    return fallback`;
}

export function buildPythonSystemMethods(ctx: ScriptTemplateContext): string {
  const { isEn, safeName } = ctx;
  return `    def on_close_button(self):
        """${isEn ? 'Hide to tray if pystray is available; otherwise prompt before closing.' : '트레이 모듈이 있으면 트레이로 숨기고, 없으면 종료 여부를 확인합니다.'}"""
        if P_TRAY_AVAILABLE:
            self.root.withdraw()
            self.start_tray_icon()
        else:
            if messagebox.askyesno(
                "${isEn ? 'Exit Confirmation' : '종료 확인'}",
                "${isEn ? 'System tray module (pystray) is unavailable. Exit app completely?' : '트레이 모듈(pystray)이 없습니다. 프로그램을 완전히 종료하시겠습니까?'}"
            ):
                self.quit_app_completely()

    def start_tray_icon(self):
        """${isEn ? 'Create an in-memory icon and register contextual tray menu actions.' : '메모리 내 아이콘 이미지를 생성하고 시스템 트레이 우클릭 메뉴를 등록합니다.'}"""
        if self.tray_icon is not None:
            return
        image = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        draw = ImageDraw.Draw(image)
        draw.ellipse([8, 8, 56, 56], fill=ACCENT_BLUE)
        draw.polygon([(32, 12), (44, 32), (32, 32), (32, 52), (20, 32), (32, 32)], fill="white")

        menu = pystray.Menu(
            pystray.MenuItem("${isEn ? 'Restore Window' : '창 열기 (복원)'}", self.restore_from_tray, default=True),
            pystray.MenuItem("${isEn ? 'Shutdown Now' : '즉시 종료 (Shutdown Now)'}", self.immediate_shutdown_from_tray),
            pystray.MenuItem("${isEn ? 'Restart Now' : '즉시 재시작 (Restart Now)'}", self.immediate_restart_from_tray),
            pystray.MenuItem("${isEn ? 'Exit Completely' : '완전 종료 (Exit)'}", self.quit_app_completely)
        )
        self.tray_icon = pystray.Icon(
            "${safeName}",
            image,
            "${isEn ? `${safeName} Active in Tray` : `${safeName} 트레이 대기 중`}",
            menu
        )
        threading.Thread(target=self.tray_icon.run, daemon=True).start()

    def immediate_shutdown_from_tray(self, icon=None, item=None):
        self.mode = "shutdown"
        self.root.after(0, self.execute_power_action)

    def immediate_restart_from_tray(self, icon=None, item=None):
        self.mode = "restart"
        self.root.after(0, self.execute_power_action)

    def restore_from_tray(self, icon=None, item=None):
        if self.tray_icon:
            self.tray_icon.stop()
            self.tray_icon = None
        self.root.after(0, self.root.deiconify)

    def quit_app_completely(self, icon=None, item=None):
        self.timer_running = False
        if self.tray_icon:
            self.tray_icon.stop()
            self.tray_icon = None
        self.root.quit()
        sys.exit(0)

    def check_startup_reg(self):
        """${isEn ? 'Inspect HKCU Run registry key to detect whether startup launch is enabled.' : 'Windows 레지스트리 Run 키를 조회하여 시작 프로그램 등록 여부를 확인합니다.'}"""
        if not WINDOWS_REG_AVAILABLE:
            return False
        try:
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, winreg.KEY_READ)
            try:
                winreg.QueryValueEx(key, "${safeName}")
                winreg.CloseKey(key)
                return True
            except FileNotFoundError:
                winreg.CloseKey(key)
                return False
        except Exception:
            return False

    def toggle_startup(self):
        """${isEn ? 'Register or remove the executable in Windows CurrentVersion\\\\Run.' : 'Windows 시작 시 자동 실행 레지스트리 값을 등록하거나 해제합니다.'}"""
        if not WINDOWS_REG_AVAILABLE:
            messagebox.showerror("${isEn ? 'Unsupported OS' : '오류'}", "${isEn ? 'Windows startup registry is only supported on Windows.' : 'Windows 환경에서만 시작 프로그램 등록을 지원합니다.'}")
            self.auto_start.set(False)
            return

        exe_path = os.path.abspath(sys.argv[0])
        cmd_val = f'"{sys.executable}" "{exe_path}"' if exe_path.endswith(".py") else f'"{exe_path}"'
        try:
            key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, winreg.KEY_WRITE)
            if self.auto_start.get():
                winreg.SetValueEx(key, "${safeName}", 0, winreg.REG_SZ, cmd_val)
                messagebox.showinfo("${isEn ? 'Startup Enabled' : '등록 완료'}", "${isEn ? 'Registered for automatic startup with Windows.' : 'Windows 시작 시 자동 실행되도록 등록되었습니다.'}")
            else:
                try:
                    winreg.DeleteValue(key, "${safeName}")
                    messagebox.showinfo("${isEn ? 'Startup Disabled' : '해제 완료'}", "${isEn ? 'Removed from Windows startup items.' : '시작 프로그램 자동 실행이 해제되었습니다.'}")
                except FileNotFoundError:
                    pass
            winreg.CloseKey(key)
        except Exception as e:
            messagebox.showerror("${isEn ? 'Registry Error' : '레지스트리 오류'}", f"${isEn ? 'Failed to update startup key' : '레지스트리 수정 실패'}: {e}")
            self.auto_start.set(not self.auto_start.get())

    def execute_power_action(self):
        """${isEn ? 'Execute the selected OS-level power command safely.' : '선택된 운영체제 전원 제어 명령(/f 강제 종료 포함)을 즉시 실행합니다.'}"""
        if self.tray_icon:
            self.tray_icon.stop()
            self.tray_icon = None

        if self.mode == "shutdown":
            os.system("shutdown /s /f /t 5")
        elif self.mode == "restart":
            os.system("shutdown /r /f /t 5")
        elif self.mode == "sleep":
            os.system("rundll32.exe powrprof.dll,SetSuspendState 0,1,0")
        elif self.mode == "screenoff":
            os.system('powershell (Add-Type \\'[DllImport("user32.dll")]public static extern int SendMessage(int hWnd, int hMsg, int wParam, int lParam);\\' -Name a -PassThru)::SendMessage(-1,0x0112,0xF170,2)')
        elif self.mode == "logout":
            os.system("shutdown /l /f")

        messagebox.showinfo(
            "${isEn ? 'Power Command Dispatched' : '전원 제어 실행'}",
            "${isEn ? 'System power command executed successfully.' : '시스템 전원 제어 명령이 정상적으로 실행되었습니다.'}"
        )
        self.root.quit()


if __name__ == "__main__":
    root = tk.Tk()
    app = PowerTimerApp(root)
    root.mainloop()`;
}
