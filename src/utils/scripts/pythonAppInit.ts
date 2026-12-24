import type { ScriptTemplateContext } from './scriptShared';

export function buildPythonAppInitAndPresets(ctx: ScriptTemplateContext): string {
  const { isEn, safeName, appVersion } = ctx;
  return `class PowerTimerApp:
    """${isEn ? 'Main desktop timer window controller with system tray and Windows startup support.' : '시스템 트레이 및 시작 프로그램 등록을 지원하는 메인 전원 제어 GUI 클래스'}"""

    def __init__(self, root):
        self.root = root
        self.lang = DEFAULT_LANG or detect_system_language()

        # ${isEn ? 'Configure window title, fixed dimensions, and dark canvas theme' : '메인 윈도우 제목, 크기 고정 및 다크 배경 테마 초기화'}
        self.root.title("${isEn ? `${safeName} v${appVersion} — Power Off / Reboot Timer` : `${safeName} v${appVersion} — 전원 종료/재시작 타이머`}")
        self.root.geometry("390x510")
        self.root.resizable(False, False)
        self.root.configure(bg=DARK_BG)

        # ${isEn ? 'Keep window pinned on top of other desktop windows by default' : '다른 창 위에 항상 고정(Always on Top) 기본 활성화'}
        self.always_on_top = tk.BooleanVar(value=True)
        self.root.attributes("-topmost", True)

        self.mode = "shutdown"
        self.run_type = "timer"
        self.remaining_seconds = 0
        self.timer_running = False
        self.timer_paused = False
        self.favorites = []
        self.tray_icon = None

        # ${isEn ? 'Minimize to system tray on close instead of terminating abruptly' : '창 닫기 버튼 클릭 시 즉시 종료하지 않고 트레이로 최소화'}
        self.root.protocol("WM_DELETE_WINDOW", self.on_close_button)
        self.load_favorites()
        self.auto_start = tk.BooleanVar(value=self.check_startup_reg())
        self.create_widgets()

    def load_favorites(self):
        """${isEn ? 'Load saved presets from JSON file or create localized defaults.' : '저장된 즐겨찾기 JSON 파일을 불러오거나 언어별 기본 프리셋을 생성합니다.'}"""
        if os.path.exists(CONFIG_FILE):
            try:
                with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                    self.favorites = json.load(f)
                    return
            except Exception:
                pass
        self.load_default_presets()

    def load_default_presets(self):
        """${isEn ? 'Initialize default quick presets matching the active language.' : '현재 언어에 맞는 기본 빠른 타이머 프리셋을 초기화합니다.'}"""
        if self.lang == "en":
            self.favorites = [
                {"label": "Shutdown after movie (2h)", "mode": "shutdown", "seconds": 7200},
                {"label": "Lunch break quick reboot (1h)", "mode": "restart", "seconds": 3600},
                {"label": "Short focus shutdown (15m)", "mode": "shutdown", "seconds": 900}
            ]
        else:
            self.favorites = [
                {"label": "영화 시청 후 종료 (2시간)", "mode": "shutdown", "seconds": 7200},
                {"label": "점심시간 빠른 재부팅 (1시간)", "mode": "restart", "seconds": 3600},
                {"label": "15분 집중 후 종료", "mode": "shutdown", "seconds": 900}
            ]
        self.save_favorites()

    def save_favorites(self):
        """${isEn ? 'Persist favorite presets cleanly with UTF-8 encoding.' : '즐겨찾기 목록을 UTF-8 인코딩으로 JSON 파일에 저장합니다.'}"""
        try:
            with open(CONFIG_FILE, "w", encoding="utf-8") as f:
                json.dump(self.favorites, f, indent=4, ensure_ascii=False)
        except Exception:
            pass`;
}
