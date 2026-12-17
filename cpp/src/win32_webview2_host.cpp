#include "pc_v3/win32_webview2_host.hpp"
#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/self_updater.hpp"

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <sstream>
#include <thread>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <shellapi.h>
#include <objbase.h>
#include <winreg.h>
#if __has_include(<WebView2.h>)
#include <WebView2.h>
#define PC_HAS_WEBVIEW2_HEADER 1
#else
#define PC_HAS_WEBVIEW2_HEADER 0
#endif
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "advapi32.lib")
#else
#include <sys/statvfs.h>
#endif

namespace pc_v3 {

namespace {
std::mutex g_mutex_lock;
#ifdef _WIN32
HANDLE g_single_instance_mutex = nullptr;

std::wstring toWide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
    return w;
}

std::string toUtf8(const wchar_t* wide) {
    if (!wide || wide[0] == L'\0') return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, wide, -1, nullptr, 0, nullptr, nullptr);
    if (n <= 1) return "";
    std::string out(static_cast<size_t>(n - 1), '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide, -1, out.data(), n, nullptr, nullptr);
    return out;
}

std::filesystem::path fsPathFromUtf8(const std::string& utf8) {
    return std::filesystem::path(toWide(utf8));
}

std::string fsPathToUtf8(const std::filesystem::path& p) {
    return toUtf8(p.c_str());
}
#endif
}  // namespace

NativeHardwareSuite::~NativeHardwareSuite() {
#ifdef _WIN32
    auto freeMod = [](void*& h) {
        if (h) {
            FreeLibrary(reinterpret_cast<HMODULE>(h));
            h = nullptr;
        }
    };
    freeMod(h_power_core_);
    freeMod(h_firewall_);
    freeMod(h_sys_hook_);
    freeMod(h_power_exec_);
    freeMod(h_net_beacon_);
    freeMod(h_sched_crypto_);
    freeMod(h_disk_flush_);
    freeMod(h_audio_dimmer_);
    freeMod(h_display_ddc_);
    freeMod(h_idle_input_);
    freeMod(h_tcp_dispatch_);
    freeMod(h_ping_scan_);
#endif
}

void NativeHardwareSuite::loadAvailableDlls() {
#ifdef _WIN32
    std::string exe_dir = Win32WebView2Host::executableDirectory();
    auto tryLoad = [this, &exe_dir](const wchar_t* name, void*& slot) {
        if (slot) return;
        HMODULE mod = nullptr;
        if (!exe_dir.empty()) {
            std::filesystem::path full = fsPathFromUtf8(exe_dir) / std::filesystem::path(name);
            mod = LoadLibraryW(full.c_str());
        }
        if (!mod) {
            mod = LoadLibraryW(name);
        }
        if (mod) {
            slot = mod;
            ++loaded_count_;
        }
    };
    tryLoad(L"PowerCoreNative.dll", h_power_core_);
    tryLoad(L"FirewallNative.dll", h_firewall_);
    tryLoad(L"SysPowerHook.dll", h_sys_hook_);
    tryLoad(L"PowerExecNative.dll", h_power_exec_);
    tryLoad(L"NetBeaconEngine.dll", h_net_beacon_);
    tryLoad(L"ScheduleCrypto.dll", h_sched_crypto_);
    tryLoad(L"DiskFlushNative.dll", h_disk_flush_);
    tryLoad(L"AudioDimmerNative.dll", h_audio_dimmer_);
    tryLoad(L"DisplayDdcNative.dll", h_display_ddc_);
    tryLoad(L"LowLevelInputIdleNative.dll", h_idle_input_);
    tryLoad(L"CommanderTcpDispatcherNative.dll", h_tcp_dispatch_);
    tryLoad(L"CommanderPingScannerNative.dll", h_ping_scan_);
#endif
}

bool NativeHardwareSuite::preShutdownSync() {
#ifdef _WIN32
    if (h_disk_flush_) {
        using FnPreSync = BOOL(__stdcall*)(void);
        auto fn = reinterpret_cast<FnPreSync>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_disk_flush_), "NativePreShutdownSync"));
        if (fn) {
            return fn() != FALSE;
        }
    }
    return RegFlushKey(HKEY_CURRENT_USER) == ERROR_SUCCESS;
#else
    return true;
#endif
}

uint64_t NativeHardwareSuite::getSystemIdleMs() {
#ifdef _WIN32
    if (h_idle_input_) {
        using FnIdleMs = DWORD(__stdcall*)(void);
        auto fn = reinterpret_cast<FnIdleMs>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_idle_input_), "NativeGetSystemIdleMilliseconds"));
        if (fn) {
            return static_cast<uint64_t>(fn());
        }
    }
    LASTINPUTINFO lii{};
    lii.cbSize = sizeof(LASTINPUTINFO);
    if (GetLastInputInfo(&lii)) {
        return static_cast<uint64_t>(static_cast<DWORD>(GetTickCount() - lii.dwTime));
    }
    return 0;
#else
    return 0;
#endif
}

bool NativeHardwareSuite::setHardwareBrightness(int percent) {
    const int clamped = std::clamp(percent, 0, 100);
#ifdef _WIN32
    if (h_display_ddc_) {
        using FnSetBrightness = int(__stdcall*)(int);
        auto fn = reinterpret_cast<FnSetBrightness>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_display_ddc_), "NativeSetHardwareBrightness"));
        if (fn) {
            return fn(clamped) > 0;
        }
    }
    return false;
#else
    (void)clamped;
    return true;
#endif
}

bool NativeHardwareSuite::setMasterMute(bool muted) {
#ifdef _WIN32
    if (h_audio_dimmer_) {
        using FnSetMute = BOOL(__stdcall*)(BOOL);
        auto fn = reinterpret_cast<FnSetMute>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_audio_dimmer_), "NativeSetMasterMute"));
        if (fn) {
            return fn(muted ? TRUE : FALSE) != FALSE;
        }
    }
    return false;
#else
    (void)muted;
    return true;
#endif
}

bool NativeHardwareSuite::setSleepPrevention(bool prevent_sleep, bool keep_display) {
#ifdef _WIN32
    if (h_power_core_) {
        using FnSleepPrev = BOOL(__stdcall*)(int, int);
        auto fn = reinterpret_cast<FnSleepPrev>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_power_core_), "NativeSetSleepPrevention"));
        if (fn) {
            return fn(prevent_sleep ? 1 : 0, keep_display ? 1 : 0) != FALSE;
        }
    }
    EXECUTION_STATE flags = ES_CONTINUOUS;
    if (prevent_sleep) {
        flags |= ES_SYSTEM_REQUIRED | ES_AWAYMODE_REQUIRED;
    }
    if (keep_display) {
        flags |= ES_DISPLAY_REQUIRED;
    }
    return SetThreadExecutionState(flags) != 0;
#else
    (void)prevent_sleep;
    (void)keep_display;
    return true;
#endif
}

bool NativeHardwareSuite::executePowerAction(const std::string& action, int grace_sec, bool force_close) {
    if (action == "cancel") {
        return cancelScheduledPower();
    }
#ifdef _WIN32
    if (action == "lock") {
        if (h_sys_hook_) {
            using FnLock = BOOL(__stdcall*)(void);
            auto fn = reinterpret_cast<FnLock>(GetProcAddress(reinterpret_cast<HMODULE>(h_sys_hook_), "NativeLockWorkStation"));
            if (fn) {
                if (fn()) return true;
            }
        }
        return lockWorkstation();
    }
    if (action == "screenoff") {
        if (h_sys_hook_) {
            using FnScreen = BOOL(__stdcall*)(void);
            auto fn = reinterpret_cast<FnScreen>(GetProcAddress(reinterpret_cast<HMODULE>(h_sys_hook_), "NativeTurnOffMonitor"));
            if (fn && fn()) {
                return true;
            }
        }
        DWORD_PTR dwResult = 0;
        SendMessageTimeoutW(HWND_BROADCAST, WM_SYSCOMMAND, SC_MONITORPOWER, 2, SMTO_ABORTIFHUNG | SMTO_BLOCK, 500, &dwResult);
        return true;
    }
    if (action == "alarm" || action == "notify") {
        return true;
    }
    if (action == "shutdown" || action == "restart" || action == "reboot" ||
        action == "sleep" || action == "hibernate" ||
        action == "logout" || action == "logoff") {
        (void)setSleepPrevention(false, false);
        (void)preShutdownSync();
    }
    if (h_audio_dimmer_ && (action == "shutdown" || action == "sleep" || action == "hibernate")) {
        using FnFadeAudio = BOOL(__stdcall*)(float, int);
        auto fn_fade = reinterpret_cast<FnFadeAudio>(
            GetProcAddress(reinterpret_cast<HMODULE>(h_audio_dimmer_), "NativeFadeMasterVolume"));
        if (fn_fade) {
            (void)fn_fade(0.0f, 250);
        }
    }
    if (h_power_exec_) {
        if (action == "shutdown" || action == "restart" || action == "reboot") {
            using FnShutdown = BOOL(__stdcall*)(BOOL, BOOL, DWORD, const wchar_t*);
            auto fn = reinterpret_cast<FnShutdown>(GetProcAddress(reinterpret_cast<HMODULE>(h_power_exec_), "NativeExecuteSystemShutdown"));
            if (fn) {
                BOOL reboot = (action == "restart" || action == "reboot") ? TRUE : FALSE;
                return fn(reboot, force_close ? TRUE : FALSE, static_cast<DWORD>(std::max(0, grace_sec)), nullptr) == TRUE;
            }
        }
        if (action == "sleep" || action == "hibernate") {
            using FnSuspend = BOOL(__stdcall*)(BOOL, BOOL);
            auto fn = reinterpret_cast<FnSuspend>(GetProcAddress(reinterpret_cast<HMODULE>(h_power_exec_), "NativeExecuteSuspendState"));
            if (fn) {
                BOOL is_hib = (action == "hibernate") ? TRUE : FALSE;
                return fn(is_hib, force_close ? TRUE : FALSE) == TRUE;
            }
        }
        if (action == "logout" || action == "logoff") {
            using FnLogoff = BOOL(__stdcall*)(BOOL);
            auto fn = reinterpret_cast<FnLogoff>(GetProcAddress(reinterpret_cast<HMODULE>(h_power_exec_), "NativeExecuteLogoff"));
            if (fn) {
                return fn(force_close ? TRUE : FALSE) == TRUE;
            }
        }
    }
    if (action == "shutdown" || action == "restart" || action == "reboot") {
        std::string flags = (action == "restart" || action == "reboot") ? "/r" : "/s";
        if (force_close) flags += " /f";
        std::string cmd = "shutdown " + flags + " /t " + std::to_string(std::max(0, grace_sec));
        STARTUPINFOA si{};
        PROCESS_INFORMATION pi{};
        si.cb = sizeof(si);
        si.dwFlags = STARTF_USESHOWWINDOW;
        si.wShowWindow = SW_HIDE;
        if (CreateProcessA(nullptr, const_cast<char*>(cmd.c_str()), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
            CloseHandle(pi.hProcess);
            CloseHandle(pi.hThread);
            return true;
        }
        return WinExec(cmd.c_str(), SW_HIDE) > 31;
    }
    if (action == "logout" || action == "logoff") {
        return ExitWindowsEx(EWX_LOGOFF | (force_close ? EWX_FORCEIFHUNG : 0), 0) != FALSE;
    }
    if (action == "sleep" || action == "hibernate") {
        HMODULE hPowr = LoadLibraryA("powrprof.dll");
        if (hPowr) {
            using FnSetSuspend = BOOLEAN (WINAPI*)(BOOLEAN, BOOLEAN, BOOLEAN);
            auto fnSet = reinterpret_cast<FnSetSuspend>(GetProcAddress(hPowr, "SetSuspendState"));
            if (fnSet) {
                BOOLEAN hib = (action == "hibernate") ? TRUE : FALSE;
                BOOLEAN res = fnSet(hib, force_close ? TRUE : FALSE, FALSE);
                FreeLibrary(hPowr);
                return res != FALSE;
            }
            FreeLibrary(hPowr);
        }
        std::string cmd = (action == "hibernate") ? "shutdown /h" : "rundll32.exe powrprof.dll,SetSuspendState 0,1,0";
        return WinExec(cmd.c_str(), SW_HIDE) > 31;
    }
    return true;
#else
    (void)action;
    (void)grace_sec;
    (void)force_close;
    return true;
#endif
}

bool NativeHardwareSuite::cancelScheduledPower() {
#ifdef _WIN32
    if (h_power_exec_) {
        using FnAbort = BOOL(__stdcall*)(void);
        auto fn = reinterpret_cast<FnAbort>(GetProcAddress(reinterpret_cast<HMODULE>(h_power_exec_), "NativeAbortSystemShutdown"));
        if (fn && fn()) {
            return true;
        }
    }
    STARTUPINFOA si{};
    PROCESS_INFORMATION pi{};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    if (CreateProcessA(nullptr, const_cast<char*>("shutdown /a"), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
        CloseHandle(pi.hProcess);
        CloseHandle(pi.hThread);
        return true;
    }
    return WinExec("shutdown /a", SW_HIDE) > 31;
#else
    return true;
#endif
}

bool NativeHardwareSuite::lockWorkstation() {
#ifdef _WIN32
    if (h_sys_hook_) {
        using FnLock = BOOL(__stdcall*)(void);
        auto fn = reinterpret_cast<FnLock>(GetProcAddress(reinterpret_cast<HMODULE>(h_sys_hook_), "NativeLockWorkStation"));
        if (fn && fn()) return true;
    }
    return LockWorkStation() != FALSE;
#else
    return true;
#endif
}

bool NativeHardwareSuite::ensureFirewallPorts(
    uint16_t tcp_port,
    uint16_t udp_bypass,
    uint16_t udp_beacon,
    const std::string& app_version
) {
#ifdef _WIN32
    if (h_firewall_) {
        std::string exe_dir = Win32WebView2Host::executableDirectory();
        using FnBatch = int(__stdcall*)(const wchar_t*, const wchar_t*);
        auto fn_batch = reinterpret_cast<FnBatch>(GetProcAddress(reinterpret_cast<HMODULE>(h_firewall_), "NativeBatchRegisterSuite"));
        if (fn_batch) {
            fn_batch(toWide(exe_dir).c_str(), toWide(app_version).c_str());
        }
        using FnPort = int(__stdcall*)(const wchar_t*, int, const wchar_t*, int);
        auto fn_port = reinterpret_cast<FnPort>(GetProcAddress(reinterpret_cast<HMODULE>(h_firewall_), "NativeAddPortRule"));
        if (fn_port) {
            wchar_t port_buf[16];
            _snwprintf(port_buf, 15, L"%d", tcp_port);
            fn_port(L"PowerController TCP Custom Port", 6, port_buf, 1);
            _snwprintf(port_buf, 15, L"%d", 9989);
            fn_port(L"PowerController TCP Session Hub", 6, port_buf, 1);
            _snwprintf(port_buf, 15, L"%d", 9990);
            fn_port(L"PowerController TCP Pairing", 6, port_buf, 1);
            _snwprintf(port_buf, 15, L"%d", udp_beacon);
            fn_port(L"PowerController UDP Beacon", 17, port_buf, 1);
            _snwprintf(port_buf, 15, L"%d", udp_bypass);
            fn_port(L"PowerController UDP Bypass", 17, port_buf, 1);
        }
        return true;
    }
#else
    (void)tcp_port;
    (void)udp_bypass;
    (void)udp_beacon;
    (void)app_version;
#endif
    return true;
}

#ifdef _WIN32
namespace {

constexpr UINT WM_TRAY_CALLBACK = WM_APP + 101;
constexpr UINT WM_WEBVIEW2_FALLBACK = WM_APP + 102;
constexpr UINT WM_SELF_UPDATE_EXIT = WM_APP + 103;
constexpr UINT WM_FALLBACK_UPDATE_PROMPT = WM_APP + 104;
constexpr UINT WM_POST_WEB_EVENT = WM_APP + 105;
constexpr UINT WM_UPDATE_TRAY_STATUS = WM_APP + 106;
constexpr UINT WM_SHOW_TRAY_BALLOON = WM_APP + 107;
constexpr UINT IDM_TRAY_STATUS = 6000;
constexpr UINT IDM_TRAY_OPEN = 6001;
constexpr UINT IDM_TRAY_EXIT = 6002;
constexpr UINT IDM_TRAY_PAUSE_RESUME = 6003;
constexpr UINT IDM_TRAY_CANCEL_TIMER = 6004;
constexpr UINT IDM_TRAY_LOCK_NOW = 6005;
constexpr UINT IDM_TRAY_SLEEP_NOW = 6006;
constexpr UINT IDM_TRAY_SHUTDOWN_NOW = 6007;
constexpr UINT IDM_TRAY_RESTART_NOW = 6008;
constexpr UINT IDM_TRAY_HIDE = 6009;
constexpr UINT IDM_TRAY_SHUTDOWN_BASE = 6100; // +1..+6
constexpr UINT IDM_TRAY_RESTART_BASE = 6200;  // +1..+6
constexpr UINT ID_RULE_MODAL_TIMER = 5001;
constexpr UINT ID_SELF_UPDATE_EXIT_TIMER = 5003;
constexpr int IDC_RULE_CLOSE_BTN = 5002;

constexpr int kQuickTimerPresetsSec[6] = {60, 300, 600, 900, 1800, 3600};

struct TrayBalloonPayload {
    std::wstring title;
    std::wstring message;
    bool is_warning = false;
};

bool isTrayKoreanLang(const TrayStatus& st) {
    if (st.lang == "en" || st.lang == "EN") return false;
    if (st.lang == "ko" || st.lang == "KO") return true;
    return PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_KOREAN;
}

std::wstring formatDurationHmsW(int total_sec) {
    int s = std::max(0, total_sec);
    int h = s / 3600;
    int m = (s % 3600) / 60;
    int rem = s % 60;
    wchar_t buf[32]{};
    _snwprintf(buf, 31, L"%02d:%02d:%02d", h, m, rem);
    return std::wstring(buf);
}

std::wstring formatModeLabelW(const std::string& mode, bool ko) {
    if (mode == "reboot" || mode == "restart") return ko ? L"재시작" : L"Restart";
    if (mode == "sleep" || mode == "hibernate") return ko ? L"절전" : L"Sleep";
    if (mode == "screenoff") return ko ? L"화면 끄기" : L"Screen Off";
    if (mode == "logout" || mode == "logoff") return ko ? L"로그아웃" : L"Sign Out";
    if (mode == "alarm" || mode == "notify") return ko ? L"알람" : L"Alarm";
    if (mode == "lock") return ko ? L"잠금" : L"Lock";
    return ko ? L"종료" : L"Shutdown";
}

std::wstring buildTrayHeaderOrTipText(AppRole role, const std::string& app_title, const TrayStatus& st) {
    const bool ko = isTrayKoreanLang(st);
    if (role == AppRole::NetworkScheduler) {
        std::wstring base = ko ? L"PowerNetworkScheduler v3.0" : L"PowerNetworkScheduler v3.0";
        wchar_t buf[160]{};
        if (ko) {
            _snwprintf(buf, 159, L"%ls | 온라인 %d/%d · 세션 %d", base.c_str(), st.online_hosts, st.total_hosts, st.active_sessions);
        } else {
            _snwprintf(buf, 159, L"%ls | Online %d/%d · Sessions %d", base.c_str(), st.online_hosts, st.total_hosts, st.active_sessions);
        }
        return std::wstring(buf);
    }
    if (st.timer_running) {
        std::wstring m = formatModeLabelW(st.active_mode, ko);
        std::wstring t = formatDurationHmsW(st.remaining_seconds);
        if (ko) {
            return L"PowerController - " + m + L" " + t + (st.timer_paused ? L" (일시정지)" : L" 남음");
        }
        return L"PowerController - " + m + L" " + t + (st.timer_paused ? L" (Paused)" : L" left");
    }
    if (st.rules_count > 0) {
        wchar_t buf[160]{};
        if (ko) {
            _snwprintf(buf, 159, L"PowerController v3.0 - 대기 중 (예약 규칙 %d건)", st.rules_count);
        } else {
            _snwprintf(buf, 159, L"PowerController v3.0 - Idle (%d Rules Active)", st.rules_count);
        }
        return std::wstring(buf);
    }
    (void)app_title;
    return ko ? L"PowerController v3.0 - 대기 중 (트레이 상주)" : L"PowerController v3.0 - Ready in Tray";
}

struct RuleModalState {
    int remaining = 30;
    std::wstring rule_name;
    std::wstring mode_name;
    HWND label_hwnd = nullptr;
    HWND btn_hwnd = nullptr;
};

#if PC_HAS_WEBVIEW2_HEADER
struct WebViewRuntimeState {
    HWND hwnd = nullptr;
    Win32WebView2Host* host = nullptr;
    std::wstring target_uri;
    std::wstring virtual_host = L"powercontroller.local";
    AppRole role = AppRole::ClientAgent;
    ICoreWebView2Controller* controller = nullptr;
    ICoreWebView2* webview = nullptr;
    std::atomic<bool> window_destroyed{false};
    bool initialized = false;
};

class WebMessageHandler final : public ICoreWebView2WebMessageReceivedEventHandler {
public:
    explicit WebMessageHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) || IsEqualIID(riid, IID_ICoreWebView2WebMessageReceivedEventHandler)) {
            *ppv = static_cast<ICoreWebView2WebMessageReceivedEventHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(ICoreWebView2* sender, ICoreWebView2WebMessageReceivedEventArgs* args) override {
        if (!sender || !args || !state_ || state_->window_destroyed.load() || !state_->host) return S_OK;
        LPWSTR raw_msg = nullptr;
        HRESULT hr = args->TryGetWebMessageAsString(&raw_msg);
        if (FAILED(hr) || !raw_msg) {
            hr = args->get_WebMessageAsJson(&raw_msg);
        }
        if (SUCCEEDED(hr) && raw_msg) {
            std::string req_utf8 = toUtf8(raw_msg);
            CoTaskMemFree(raw_msg);
            std::string resp_utf8 = state_->host->handleWebRpcMessage(req_utf8);
            std::wstring resp_wide = toWide(resp_utf8);
            sender->PostWebMessageAsJson(resp_wide.c_str());
        }
        return S_OK;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};

class ControllerCompletedHandler final : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
public:
    explicit ControllerCompletedHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) ||
            IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)) {
            *ppv = static_cast<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(HRESULT result, ICoreWebView2Controller* controller) override {
        if (!state_ || state_->window_destroyed.load() || !IsWindow(state_->hwnd)) {
            if (controller) controller->Close();
            return S_OK;
        }
        if (FAILED(result) || !controller) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
            return result;
        }
        state_->controller = controller;
        state_->controller->AddRef();

        ICoreWebView2* wv = nullptr;
        if (SUCCEEDED(controller->get_CoreWebView2(&wv)) && wv) {
            state_->webview = wv;
            state_->initialized = true;

            const std::wstring w_vhost = state_->virtual_host.empty()
                ? L"powercontroller.local"
                : state_->virtual_host;
            const std::string vhost_utf8 = toUtf8(w_vhost.c_str());
            const std::string app_query = (state_->role == AppRole::NetworkScheduler)
                ? "app=network"
                : "app=client";

            ICoreWebView2_3* wv3 = nullptr;
            if (SUCCEEDED(wv->QueryInterface(IID_PPV_ARGS(&wv3))) && wv3) {
                std::string exe_dir = Win32WebView2Host::executableDirectory();
                std::filesystem::path dist_path = fsPathFromUtf8(exe_dir) / L"dist";
                std::error_code ec;
                if (!std::filesystem::exists(dist_path, ec)) {
                    dist_path = fsPathFromUtf8(exe_dir);
                }
                std::wstring wdist = dist_path.wstring();
                wv3->SetVirtualHostNameToFolderMapping(
                    w_vhost.c_str(),
                    wdist.c_str(),
                    COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW
                );
                wv3->Release();
            }

            std::string nav_uri = toUtf8(state_->target_uri.c_str());
            if (nav_uri.rfind("file://", 0) == 0) {
                size_t idx = nav_uri.find("dist/");
                if (idx != std::string::npos) {
                    std::string rel = nav_uri.substr(idx + 5);
                    nav_uri = "http://" + vhost_utf8 + "/" + rel;
                } else {
                    size_t last_slash = nav_uri.find_last_of("/\\");
                    if (last_slash != std::string::npos) {
                        std::string fname = nav_uri.substr(last_slash + 1);
                        nav_uri = "http://" + vhost_utf8 + "/" + fname;
                    } else {
                        nav_uri = "http://" + vhost_utf8 + "/index.html";
                    }
                }
            }
            if (nav_uri.rfind("http://", 0) == 0 || nav_uri.rfind("https://", 0) == 0) {
                if (nav_uri.find("app=") == std::string::npos) {
                    nav_uri += (nav_uri.find('?') == std::string::npos ? "?" : "&") + app_query;
                }
            }

            ICoreWebView2Settings* settings = nullptr;
            if (SUCCEEDED(wv->get_Settings(&settings)) && settings) {
                settings->put_AreDefaultContextMenusEnabled(FALSE);
                settings->put_AreDevToolsEnabled(FALSE);
                settings->put_IsStatusBarEnabled(FALSE);
                settings->Release();
            }

            RECT bounds{};
            GetClientRect(state_->hwnd, &bounds);
            controller->put_Bounds(bounds);
            controller->put_IsVisible(TRUE);

            EventRegistrationToken tok{};
            auto* msg_handler = new WebMessageHandler(state_);
            wv->add_WebMessageReceived(msg_handler, &tok);
            msg_handler->Release();

            if (!nav_uri.empty()) {
                wv->Navigate(toWide(nav_uri).c_str());
            }
            if (state_->host) {
                state_->host->setWebViewReady(true);
            }
        } else {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
        }
        return S_OK;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};

class EnvCompletedHandler final : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
public:
    explicit EnvCompletedHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) ||
            IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)) {
            *ppv = static_cast<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(HRESULT result, ICoreWebView2Environment* env) override {
        if (!state_ || state_->window_destroyed.load() || !IsWindow(state_->hwnd)) return S_OK;
        if (FAILED(result) || !env) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
            return result;
        }
        auto* ctrl_handler = new ControllerCompletedHandler(state_);
        HRESULT hr = env->CreateCoreWebView2Controller(state_->hwnd, ctrl_handler);
        ctrl_handler->Release();
        if (FAILED(hr)) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
        }
        return hr;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};
#endif

struct MainWindowContext {
    Win32WebView2Host* host = nullptr;
    LicenseEngine* license = nullptr;
    NetV3Transport* transport = nullptr;
    AppRole role = AppRole::ClientAgent;
    std::string app_title;
    std::string target_uri;
    int min_width = 760;
    int min_height = 560;
    bool minimize_to_tray = true;
    bool tray_hint_shown = false;
    HICON tray_icon = nullptr;
    HWND fallback_label = nullptr;
    bool exit_requested = false;
#if PC_HAS_WEBVIEW2_HEADER
    WebViewRuntimeState wv_state;
#endif
};

void renderFallbackLabel(HWND hwnd, MainWindowContext* c) {
    if (!c || c->fallback_label) return;
    auto lic = c->license->currentLicense();
    std::ostringstream status;
    status << c->app_title << "\r\n\r\n"
           << "Protocol: Commercial v3.0 (HMAC-SHA256 + Anti-Replay +/-60s)\r\n"
           << "HWID: " << c->license->deviceHwid() << "\r\n"
           << "Tier: " << lic.tier_name << " (Max Seats: "
           << (lic.max_seats == 0 ? "Unlimited" : std::to_string(lic.max_seats)) << ")\r\n"
           << "Listeners: TCP " << c->transport->activeTcpPort()
           << " | UDP Bypass " << c->transport->activeUdpBypassPort()
           << " | UDP Beacon " << c->transport->activeUdpBeaconPort() << "\r\n"
           << "UI URI: " << c->target_uri << "\r\n\r\n"
           << "[Note] WebView2Loader.dll / Edge WebView2 Runtime not available — running lightweight Win32 service console.";
    std::wstring wStatus = toWide(status.str());
    c->fallback_label = CreateWindowExW(
        0, L"STATIC", wStatus.c_str(),
        WS_CHILD | WS_VISIBLE | SS_LEFT,
        24, 24, 900, 280, hwnd, nullptr, GetModuleHandleW(nullptr), nullptr
    );
}

LRESULT CALLBACK RuleModalWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    auto* st = reinterpret_cast<RuleModalState*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    switch (msg) {
        case WM_CREATE: {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
            st = reinterpret_cast<RuleModalState*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(st));

            std::wstring text = L"[Network Rule Triggered]\nRule: " + st->rule_name +
                                L"\nAction: " + st->mode_name +
                                L"\n\nAuto-closing in " + std::to_wstring(st->remaining) + L"s...";
            st->label_hwnd = CreateWindowExW(
                0, L"STATIC", text.c_str(),
                WS_CHILD | WS_VISIBLE | SS_LEFT,
                20, 18, 360, 110, hwnd, nullptr, cs->hInstance, nullptr
            );
            st->btn_hwnd = CreateWindowExW(
                0, L"BUTTON", L"Confirm (Close)",
                WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON,
                130, 140, 140, 32, hwnd, reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDC_RULE_CLOSE_BTN)),
                cs->hInstance, nullptr
            );
            SetTimer(hwnd, ID_RULE_MODAL_TIMER, 1000, nullptr);
            return 0;
        }
        case WM_TIMER:
            if (wp == ID_RULE_MODAL_TIMER && st) {
                --st->remaining;
                if (st->remaining <= 0) {
                    KillTimer(hwnd, ID_RULE_MODAL_TIMER);
                    DestroyWindow(hwnd);
                    return 0;
                }
                std::wstring text = L"[Network Rule Triggered]\nRule: " + st->rule_name +
                                    L"\nAction: " + st->mode_name +
                                    L"\n\nAuto-closing in " + std::to_wstring(st->remaining) + L"s...";
                SetWindowTextW(st->label_hwnd, text.c_str());
            }
            return 0;
        case WM_COMMAND:
            if (LOWORD(wp) == IDC_RULE_CLOSE_BTN) {
                KillTimer(hwnd, ID_RULE_MODAL_TIMER);
                DestroyWindow(hwnd);
            }
            return 0;
        case WM_DESTROY:
            KillTimer(hwnd, ID_RULE_MODAL_TIMER);
            delete st;
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

}  // namespace
#endif

bool Win32WebView2Host::acquireSingleInstanceMutex(const std::string& mutex_name) {
#ifdef _WIN32
    std::lock_guard<std::mutex> lk(g_mutex_lock);
    if (g_single_instance_mutex) return true;
    std::wstring wname = toWide(mutex_name);
    HANDLE h = CreateMutexW(nullptr, FALSE, wname.c_str());
    if (!h) return true;
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        CloseHandle(h);
        return false;
    }
    g_single_instance_mutex = h;
    return true;
#else
    (void)mutex_name;
    return true;
#endif
}

void Win32WebView2Host::releaseSingleInstanceMutex() {
#ifdef _WIN32
    std::lock_guard<std::mutex> lk(g_mutex_lock);
    if (g_single_instance_mutex) {
        CloseHandle(g_single_instance_mutex);
        g_single_instance_mutex = nullptr;
    }
#endif
}

std::string Win32WebView2Host::executableDirectory() {
#ifdef _WIN32
    wchar_t buf[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, buf, MAX_PATH);
    if (n > 0 && n < MAX_PATH) {
        std::filesystem::path p(buf);
        return toUtf8(p.parent_path().c_str());
    }
    return "";
#else
    return ".";
#endif
}

std::string Win32WebView2Host::defaultDataDirForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler) ? "PowerNetworkScheduler" : "PowerController";
}

std::string Win32WebView2Host::defaultVirtualHostForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "powernetworkscheduler.local"
        : "powercontroller.local";
}

std::string Win32WebView2Host::defaultInstallerPrefixForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "PowerNetworkScheduler_Setup_"
        : "PowerController_Setup_";
}

std::string Win32WebView2Host::defaultRelaunchExeForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "PowerNetworkScheduler.exe"
        : "PowerController.exe";
}

std::string Win32WebView2Host::dataDirName() const {
    return config_.data_dir_name.empty() ? defaultDataDirForRole(config_.role) : config_.data_dir_name;
}

std::string Win32WebView2Host::virtualHostName() const {
    return config_.virtual_host.empty() ? defaultVirtualHostForRole(config_.role) : config_.virtual_host;
}

std::string Win32WebView2Host::installerPrefix() const {
    return config_.installer_prefix.empty()
        ? defaultInstallerPrefixForRole(config_.role)
        : SelfUpdater::sanitizeAssetPrefix(config_.installer_prefix);
}

std::string Win32WebView2Host::relaunchExeName() const {
    return defaultRelaunchExeForRole(config_.role);
}

std::string Win32WebView2Host::writableDataPath(
    const std::string& filename,
    const std::string& app_folder
) {
#ifdef _WIN32
    // Check if an explicit override exists alongside the executable in portable setups
    std::error_code ec;
    std::string exe_dir = executableDirectory();
    if (!exe_dir.empty()) {
        std::filesystem::path portable = fsPathFromUtf8(exe_dir) / fsPathFromUtf8(filename);
        if (std::filesystem::exists(portable, ec)) {
            return fsPathToUtf8(portable);
        }
    }

    const std::string folder = app_folder.empty() ? "PowerController" : app_folder;
    wchar_t local_app[MAX_PATH]{};
    DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", local_app, MAX_PATH);
    std::filesystem::path base;
    if (len > 0 && len < MAX_PATH) {
        base = std::filesystem::path(local_app) / fsPathFromUtf8(folder);
    } else if (!exe_dir.empty()) {
        base = fsPathFromUtf8(exe_dir);
    } else {
        base = std::filesystem::current_path(ec);
    }
    std::filesystem::create_directories(base, ec);
    return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
    std::error_code ec;
    std::filesystem::path raw(filename);
    if (raw.is_absolute()) {
        return raw.string();
    }
    const std::string folder = app_folder.empty() ? "PowerController" : app_folder;
    std::filesystem::path base;
    if (const char* override_dir = std::getenv("POWERCONTROLLER_SUITE_DATA_DIR");
        override_dir && override_dir[0] != '\0') {
        base = std::filesystem::path(override_dir) / folder;
    } else if (const char* home = std::getenv("HOME"); home && home[0] != '\0') {
        base = std::filesystem::path(home) / ".local" / "share" / folder;
    } else {
        base = std::filesystem::temp_directory_path(ec) / folder;
    }
    std::filesystem::create_directories(base, ec);
    return (base / raw).string();
#endif
}

namespace {
std::string htmlEscapeText(const std::string& input) {
    std::string out;
    out.reserve(input.size() + 16);
    for (char c : input) {
        switch (c) {
            case '&': out += "&amp;"; break;
            case '<': out += "&lt;"; break;
            case '>': out += "&gt;"; break;
            case '"': out += "&quot;"; break;
            case '\'': out += "&#39;"; break;
            default: out.push_back(c); break;
        }
    }
    return out;
}
}  // namespace

std::string Win32WebView2Host::sharedSuiteDataPath(const std::string& filename) {
    if (const char* override_dir = std::getenv("POWERCONTROLLER_SUITE_DATA_DIR")) {
        if (override_dir[0] != '\0') {
            std::error_code ec;
#ifdef _WIN32
            std::filesystem::path base = fsPathFromUtf8(override_dir);
            std::filesystem::create_directories(base, ec);
            return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
            std::filesystem::path base(override_dir);
            std::filesystem::create_directories(base, ec);
            return (base / filename).string();
#endif
        }
    }
#ifdef _WIN32
    std::error_code ec;
    wchar_t local_app[MAX_PATH]{};
    DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", local_app, MAX_PATH);
    std::filesystem::path base;
    if (len > 0 && len < MAX_PATH) {
        base = std::filesystem::path(local_app) / L"PowerControllerSuite";
    } else {
        base = std::filesystem::current_path(ec) / L"PowerControllerSuite";
    }
    std::filesystem::create_directories(base, ec);
    return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
    std::error_code ec;
    const char* home = std::getenv("HOME");
    std::filesystem::path base = (home && home[0] != '\0')
        ? (std::filesystem::path(home) / ".config" / "PowerControllerSuite")
        : (std::filesystem::temp_directory_path(ec) / "PowerControllerSuite");
    std::filesystem::create_directories(base, ec);
    return (base / filename).string();
#endif
}

std::string Win32WebView2Host::loadOrCreateSiteSecret(
    const std::string& app_folder,
    const std::string& preferred_secret
) {
    if (!preferred_secret.empty()) {
        return preferred_secret;
    }
    if (const char* env_sec = std::getenv("POWERCONTROLLER_SITE_SECRET")) {
        if (env_sec[0] != '\0') {
            return std::string(env_sec);
        }
    }
#ifdef _WIN32
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    {
        std::ifstream in(fsPathFromUtf8(secret_path));
        if (in) {
            std::string existing;
            std::getline(in, existing);
            while (!existing.empty() && (existing.back() == '\r' || existing.back() == '\n' || existing.back() == ' ')) {
                existing.pop_back();
            }
            if (existing.size() >= 8) {
                return existing;
            }
        }
    }
    std::string generated = CryptoV3::generateNonceHex(24);
    std::ofstream out(fsPathFromUtf8(secret_path), std::ios::trunc);
    if (out) {
        out << generated << "\n";
    }
    return generated;
#else
    (void)app_folder;
    return CryptoV3::generateNonceHex(24);
#endif
}

std::string Win32WebView2Host::resolveSamePcSiteSecret(
    const std::string& app_folder,
    const std::string& preferred_secret,
    bool allow_same_pc_anchor,
    bool* out_same_pc_linked
) {
    if (out_same_pc_linked) *out_same_pc_linked = false;
    if (!preferred_secret.empty()) {
        return preferred_secret;
    }
    if (const char* env_sec = std::getenv("POWERCONTROLLER_SITE_SECRET")) {
        if (env_sec[0] != '\0') {
            return std::string(env_sec);
        }
    }

    auto readTrimmedSecret = [](const std::string& path) -> std::string {
#ifdef _WIN32
        std::ifstream in(fsPathFromUtf8(path));
#else
        std::ifstream in(path);
#endif
        if (!in) return "";
        std::string line;
        std::getline(in, line);
        while (!line.empty() && (line.back() == '\r' || line.back() == '\n' || line.back() == ' ')) {
            line.pop_back();
        }
        return line.size() >= 8 ? line : "";
    };

    if (!allow_same_pc_anchor) {
        return loadOrCreateSiteSecret(app_folder, "");
    }

    std::string anchor_path = sharedSuiteDataPath("shared_local_secret.dat");
    std::string anchor_sec = readTrimmedSecret(anchor_path);
    if (anchor_sec.empty()) {
        // Adopt existing app secret if available, else mint fresh CSPRNG shared anchor
        std::string existing_app = readTrimmedSecret(writableDataPath("site_secret.dat", app_folder));
        anchor_sec = existing_app.empty() ? CryptoV3::generateNonceHex(24) : existing_app;
#ifdef _WIN32
        std::ofstream aout(fsPathFromUtf8(anchor_path), std::ios::trunc);
#else
        std::ofstream aout(anchor_path, std::ios::trunc);
#endif
        if (aout) {
            aout << anchor_sec << "\n";
        }
    }
    saveSiteSecret(app_folder, anchor_sec);
    if (out_same_pc_linked) *out_same_pc_linked = true;
    return anchor_sec;
}

bool Win32WebView2Host::saveSiteSecret(
    const std::string& app_folder,
    const std::string& secret
) {
    if (secret.size() < 8) return false;
#ifdef _WIN32
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    std::ofstream out(fsPathFromUtf8(secret_path), std::ios::trunc);
    if (!out) return false;
    out << secret << "\n";
    return true;
#else
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    std::ofstream out(secret_path, std::ios::trunc);
    if (!out) return false;
    out << secret << "\n";
    return true;
#endif
}

std::string Win32WebView2Host::resolveUiTargetUri(
    const std::string& configured_ui_url,
    const std::string& app_exe_name
) {
    if (configured_ui_url.rfind("http://", 0) == 0 ||
        configured_ui_url.rfind("https://", 0) == 0 ||
        configured_ui_url.rfind("file://", 0) == 0 ||
        configured_ui_url.rfind("data:", 0) == 0) {
        return configured_ui_url;
    }

    std::error_code ec;
    std::filesystem::path candidate;
    std::string exe_dir = executableDirectory();
#ifdef _WIN32
    std::filesystem::path base_dir = exe_dir.empty() ? std::filesystem::path{} : fsPathFromUtf8(exe_dir);
    std::filesystem::path cfg_path = fsPathFromUtf8(configured_ui_url);
#else
    std::filesystem::path base_dir = exe_dir.empty() ? std::filesystem::path{} : std::filesystem::path(exe_dir);
    std::filesystem::path cfg_path = std::filesystem::path(configured_ui_url);
#endif

    const std::vector<std::filesystem::path> probes = {
        base_dir / cfg_path,
        base_dir / "dist" / "index.html",
        base_dir / "index.html",
        base_dir / ".." / "dist" / "index.html",
        base_dir / ".." / ".." / "dist" / "index.html",
        std::filesystem::current_path(ec) / "dist" / "index.html",
        std::filesystem::current_path(ec) / "index.html",
        cfg_path,
        std::filesystem::path("index.html"),
    };
    for (const auto& probe : probes) {
        if (!probe.empty() && std::filesystem::exists(probe, ec)) {
            candidate = probe;
            break;
        }
    }
    if (candidate.empty() || !std::filesystem::exists(candidate, ec)) {
        const std::string safe_exe = htmlEscapeText(app_exe_name.empty() ? "PowerController.exe" : app_exe_name);
        const std::string safe_dir = htmlEscapeText(exe_dir);
        return "data:text/html;charset=utf-8,"
               "<html><body style=\"background:#eee6d8;color:#2c2217;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;padding:20px;text-align:center;\">"
               "<div style=\"background:#fbf7f0;border:1px solid #d3c5b0;padding:28px;border-radius:10px;box-shadow:0 8px 20px rgba(44,34,23,0.1);max-width:480px;\">"
               "<h2 style=\"color:#1d4ed8;margin-top:0;\">PowerController v3.0 UI Asset Missing</h2>"
               "<p style=\"color:#6c5942;font-size:14px;line-height:1.5;\">Could not locate <b>dist/index.html</b> next to <code>" + safe_exe + "</code>.</p>"
               "<p style=\"color:#2c2217;font-size:13px;background:#f3ebde;border:1px solid #d3c5b0;padding:12px;border-radius:8px;margin:16px 0;\">Please ensure the <code>dist/</code> folder is located in the same directory as the executable, or run <code>npm run build</code>.</p>"
               "<p style=\"color:#6c5942;font-size:12px;margin:0;\">Executable Directory: " + safe_dir + "</p>"
               "</div></body></html>";
    }

    std::filesystem::path abs_path = std::filesystem::weakly_canonical(candidate, ec);
    const std::filesystem::path& chosen = ec ? candidate : abs_path;
#ifdef _WIN32
    std::string p = fsPathToUtf8(chosen);
    std::replace(p.begin(), p.end(), '\\', '/');
#else
    std::string p = chosen.generic_string();
#endif
    if (!p.empty() && p[0] != '/') {
        return "file:///" + p;
    }
    return "file://" + p;
}

void Win32WebView2Host::showRuleNotificationModal30s(
    const std::string& rule_name,
    const std::string& action_mode,
    int countdown_seconds
) {
#ifdef _WIN32
    std::thread([rule_name, action_mode, countdown_seconds]() {
        HINSTANCE hInst = GetModuleHandleW(nullptr);
        WNDCLASSW wc{};
        wc.lpfnWndProc = RuleModalWndProc;
        wc.hInstance = hInst;
        wc.lpszClassName = L"PCR3RuleNotify30sClass";
        wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
        RegisterClassW(&wc);

        auto* st = new RuleModalState{
            countdown_seconds > 0 ? countdown_seconds : 30,
            toWide(rule_name),
            toWide(action_mode)
        };
        int sw = GetSystemMetrics(SM_CXSCREEN);
        int sh = GetSystemMetrics(SM_CYSCREEN);
        HWND hwnd = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
            wc.lpszClassName,
            L"PowerController v3.0 — Network Rule Alert",
            WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
            (sw - 410) / 2, (sh - 220) / 2, 410, 220,
            nullptr, nullptr, hInst, st
        );
        if (!hwnd) {
            delete st;
            return;
        }
        ShowWindow(hwnd, SW_SHOW);
        UpdateWindow(hwnd);
        MSG msg;
        while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }).detach();
#else
    (void)rule_name;
    (void)action_mode;
    (void)countdown_seconds;
#endif
}

Win32WebView2Host::Win32WebView2Host(
    WebHostConfig config,
    LicenseEngine& license,
    NetV3Transport& transport,
    NativeHardwareSuite& hardware
)
    : config_(std::move(config)),
      license_(license),
      transport_(transport),
      hardware_(hardware) {}

Win32WebView2Host::~Win32WebView2Host() = default;

void Win32WebView2Host::setCustomRpcHandler(CustomRpcCallback cb) {
    custom_rpc_cb_ = std::move(cb);
}

void Win32WebView2Host::setTrayActionHandler(TrayActionCallback cb) {
    std::lock_guard<std::mutex> lk(tray_mutex_);
    tray_action_cb_ = std::move(cb);
}

void Win32WebView2Host::updateTrayStatus(const TrayStatus& status) {
    {
        std::lock_guard<std::mutex> lk(tray_mutex_);
        tray_status_ = status;
    }
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (hwnd && IsWindow(hwnd)) {
        PostMessageW(hwnd, WM_UPDATE_TRAY_STATUS, 0, 0);
    }
#endif
}

TrayStatus Win32WebView2Host::trayStatusSnapshot() const {
    std::lock_guard<std::mutex> lk(tray_mutex_);
    return tray_status_;
}

void Win32WebView2Host::dispatchTrayAction(const TrayActionEvent& ev) {
    TrayActionCallback cb;
    {
        std::lock_guard<std::mutex> lk(tray_mutex_);
        cb = tray_action_cb_;
    }
    if (cb) {
        cb(ev);
    }
}

void Win32WebView2Host::showTrayNotification(const std::string& title, const std::string& message, bool is_warning) {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (!hwnd || !IsWindow(hwnd)) {
        return;
    }
    auto* payload = new TrayBalloonPayload{toWide(title), toWide(message), is_warning};
    if (!PostMessageW(hwnd, WM_SHOW_TRAY_BALLOON, 0, reinterpret_cast<LPARAM>(payload))) {
        delete payload;
    }
#else
    (void)title;
    (void)message;
    (void)is_warning;
#endif
}

bool Win32WebView2Host::isWindowVisible() const {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    return hwnd && IsWindow(hwnd) && ::IsWindowVisible(hwnd) != FALSE && ::IsIconic(hwnd) == FALSE;
#else
    return false;
#endif
}

void Win32WebView2Host::setMinimizeToTray(bool enabled) {
    config_.minimize_to_tray = enabled;
}

void Win32WebView2Host::setAlwaysOnTop(bool enabled) {
    config_.always_on_top = enabled;
#ifdef _WIN32
    if (active_hwnd_) {
        HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
        SetWindowPos(
            hwnd,
            enabled ? HWND_TOPMOST : HWND_NOTOPMOST,
            0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
        );
    }
#endif
}

bool Win32WebView2Host::getAutoStartEnabled(const std::string& reg_value_name) {
#ifdef _WIN32
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_READ, &hKey) != ERROR_SUCCESS) {
        return false;
    }
    std::wstring wname = toWide(reg_value_name.empty() ? "PowerController" : reg_value_name);
    DWORD type = 0;
    DWORD cbData = 0;
    LONG rc = RegQueryValueExW(hKey, wname.c_str(), nullptr, &type, nullptr, &cbData);
    RegCloseKey(hKey);
    return (rc == ERROR_SUCCESS && (type == REG_SZ || type == REG_EXPAND_SZ) && cbData > sizeof(wchar_t));
#else
    (void)reg_value_name;
    return false;
#endif
}

bool Win32WebView2Host::setAutoStartEnabled(const std::string& reg_value_name, bool enabled, bool start_in_tray) {
#ifdef _WIN32
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(
            HKEY_CURRENT_USER,
            L"Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            0,
            KEY_SET_VALUE | KEY_READ,
            &hKey) != ERROR_SUCCESS) {
        return false;
    }
    std::wstring wname = toWide(reg_value_name.empty() ? "PowerController" : reg_value_name);
    if (!enabled) {
        LONG rc = RegDeleteValueW(hKey, wname.c_str());
        RegCloseKey(hKey);
        return (rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND);
    }
    wchar_t exeBuf[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, exeBuf, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        RegCloseKey(hKey);
        return false;
    }
    std::wstring cmd = L"\"";
    cmd += exeBuf;
    cmd += L"\" --startup";
    if (start_in_tray) {
        cmd += L" --tray";
    }
    DWORD bytes = static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t));
    LONG rc = RegSetValueExW(hKey, wname.c_str(), 0, REG_SZ, reinterpret_cast<const BYTE*>(cmd.c_str()), bytes);
    RegCloseKey(hKey);
    return rc == ERROR_SUCCESS;
#else
    (void)reg_value_name;
    (void)enabled;
    (void)start_in_tray;
    return false;
#endif
}

namespace {

struct SystemTelemetrySnapshot {
    int cpu_pct = 0;
    uint64_t mem_total = 0;
    uint64_t mem_free = 0;
    uint64_t mem_used = 0;
    int mem_pct = 0;
    uint64_t disk_total = 0;
    uint64_t disk_free = 0;
    uint64_t disk_used = 0;
    int disk_pct = 0;
    uint64_t uptime_sec = 0;
    bool network_online = false;
    bool has_battery = false;
    int battery_level = -1;
    bool battery_charging = false;
    std::string battery_status = "AC Power (No Battery)";
    std::string platform =
#ifdef _WIN32
        "win32";
#else
        "linux";
#endif
};

SystemTelemetrySnapshot collectSystemTelemetry() {
    SystemTelemetrySnapshot snap;
    auto nic = NetV3Transport::detectPrimaryInterface();
    snap.network_online = (!nic.ip.empty() && nic.ip != "127.0.0.1");

#ifdef _WIN32
    static std::mutex cpu_mtx;
    static bool cpu_primed = false;
    static uint64_t prev_idle = 0, prev_kernel = 0, prev_user = 0;

    auto readWinCpu = [](uint64_t& idle, uint64_t& kernel, uint64_t& user) -> bool {
        FILETIME ft_idle{}, ft_kernel{}, ft_user{};
        if (!GetSystemTimes(&ft_idle, &ft_kernel, &ft_user)) return false;
        auto toU64 = [](const FILETIME& ft) -> uint64_t {
            return (static_cast<uint64_t>(ft.dwHighDateTime) << 32) | static_cast<uint64_t>(ft.dwLowDateTime);
        };
        idle = toU64(ft_idle);
        kernel = toU64(ft_kernel);
        user = toU64(ft_user);
        return true;
    };

    {
        std::lock_guard<std::mutex> lk(cpu_mtx);
        uint64_t idle = 0, kernel = 0, user = 0;
        if (!cpu_primed) {
            if (readWinCpu(prev_idle, prev_kernel, prev_user)) {
                cpu_primed = true;
                std::this_thread::sleep_for(std::chrono::milliseconds(40));
            }
        }
        if (cpu_primed && readWinCpu(idle, kernel, user)) {
            uint64_t didle = (idle >= prev_idle) ? (idle - prev_idle) : 0;
            uint64_t dkernel = (kernel >= prev_kernel) ? (kernel - prev_kernel) : 0;
            uint64_t duser = (user >= prev_user) ? (user - prev_user) : 0;
            uint64_t dtotal = dkernel + duser;
            if (dtotal > 0 && dtotal >= didle) {
                double busy = static_cast<double>(dtotal - didle);
                snap.cpu_pct = std::clamp(static_cast<int>((busy * 100.0 / static_cast<double>(dtotal)) + 0.5), 0, 100);
            }
            prev_idle = idle;
            prev_kernel = kernel;
            prev_user = user;
        }
    }

    MEMORYSTATUSEX ms{};
    ms.dwLength = sizeof(ms);
    if (GlobalMemoryStatusEx(&ms)) {
        snap.mem_total = ms.ullTotalPhys;
        snap.mem_free = ms.ullAvailPhys;
        snap.mem_used = (snap.mem_total >= snap.mem_free) ? (snap.mem_total - snap.mem_free) : 0;
        snap.mem_pct = std::clamp(static_cast<int>(ms.dwMemoryLoad), 0, 100);
    }

    std::wstring disk_root = L"C:\\";
    std::string exe_dir = Win32WebView2Host::executableDirectory();
    if (exe_dir.size() >= 2 && exe_dir[1] == ':') {
        std::wstring wdrive = toWide(exe_dir.substr(0, 2) + "\\");
        if (!wdrive.empty()) disk_root = wdrive;
    }
    ULARGE_INTEGER avail_bytes{}, total_bytes{}, free_bytes{};
    if (GetDiskFreeSpaceExW(disk_root.c_str(), &avail_bytes, &total_bytes, &free_bytes)) {
        snap.disk_total = total_bytes.QuadPart;
        snap.disk_free = avail_bytes.QuadPart;
        snap.disk_used = (snap.disk_total >= snap.disk_free) ? (snap.disk_total - snap.disk_free) : 0;
        if (snap.disk_total > 0) {
            double pct = static_cast<double>(snap.disk_used) * 100.0 / static_cast<double>(snap.disk_total);
            snap.disk_pct = std::clamp(static_cast<int>(pct + 0.5), 0, 100);
        }
    }

    snap.uptime_sec = GetTickCount64() / 1000ULL;

    SYSTEM_POWER_STATUS sps{};
    if (GetSystemPowerStatus(&sps)) {
        bool no_system_battery = ((sps.BatteryFlag & 128) != 0) || (sps.BatteryFlag == 255);
        if (!no_system_battery && sps.BatteryLifePercent <= 100) {
            snap.has_battery = true;
            snap.battery_level = static_cast<int>(sps.BatteryLifePercent);
            snap.battery_charging = (sps.ACLineStatus == 1) || ((sps.BatteryFlag & 8) != 0);
            if ((sps.BatteryFlag & 8) != 0) {
                snap.battery_status = "Charging";
            } else if (sps.ACLineStatus == 1) {
                snap.battery_status = "AC Connected";
            } else {
                snap.battery_status = "Discharging";
            }
        } else {
            snap.has_battery = false;
            snap.battery_level = -1;
            snap.battery_charging = false;
            snap.battery_status = (sps.ACLineStatus == 1) ? "AC Power (No Battery)" : "No Battery";
        }
    }
#else
    static std::mutex cpu_mtx;
    static bool cpu_primed = false;
    static uint64_t prev_idle = 0, prev_total = 0;

    auto readLinuxCpu = [](uint64_t& idle_out, uint64_t& total_out) -> bool {
        std::ifstream f("/proc/stat");
        if (!f) return false;
        std::string label;
        uint64_t user = 0, nice = 0, sys = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0;
        if (!(f >> label >> user >> nice >> sys >> idle >> iowait >> irq >> softirq >> steal)) return false;
        if (label != "cpu") return false;
        idle_out = idle + iowait;
        total_out = user + nice + sys + idle + iowait + irq + softirq + steal;
        return true;
    };

    {
        std::lock_guard<std::mutex> lk(cpu_mtx);
        uint64_t idle = 0, total = 0;
        if (!cpu_primed) {
            if (readLinuxCpu(prev_idle, prev_total)) {
                cpu_primed = true;
                std::this_thread::sleep_for(std::chrono::milliseconds(30));
            }
        }
        if (cpu_primed && readLinuxCpu(idle, total)) {
            uint64_t didle = (idle >= prev_idle) ? (idle - prev_idle) : 0;
            uint64_t dtotal = (total >= prev_total) ? (total - prev_total) : 0;
            if (dtotal > 0 && dtotal >= didle) {
                double busy = static_cast<double>(dtotal - didle);
                snap.cpu_pct = std::clamp(static_cast<int>((busy * 100.0 / static_cast<double>(dtotal)) + 0.5), 0, 100);
            }
            prev_idle = idle;
            prev_total = total;
        }
    }

    {
        std::ifstream memf("/proc/meminfo");
        std::string key;
        uint64_t val_kb = 0;
        std::string unit;
        uint64_t mem_total_kb = 0, mem_avail_kb = 0, mem_free_kb = 0;
        while (memf >> key >> val_kb) {
            std::getline(memf, unit);
            if (key == "MemTotal:") mem_total_kb = val_kb;
            else if (key == "MemAvailable:") mem_avail_kb = val_kb;
            else if (key == "MemFree:") mem_free_kb = val_kb;
        }
        uint64_t avail_kb = (mem_avail_kb > 0) ? mem_avail_kb : mem_free_kb;
        snap.mem_total = mem_total_kb * 1024ULL;
        snap.mem_free = avail_kb * 1024ULL;
        snap.mem_used = (snap.mem_total >= snap.mem_free) ? (snap.mem_total - snap.mem_free) : 0;
        if (snap.mem_total > 0) {
            snap.mem_pct = std::clamp(static_cast<int>((static_cast<double>(snap.mem_used) * 100.0 / static_cast<double>(snap.mem_total)) + 0.5), 0, 100);
        }
    }

    {
        struct statvfs st{};
        if (statvfs("/", &st) == 0 && st.f_blocks > 0) {
            uint64_t bsize = st.f_frsize > 0 ? static_cast<uint64_t>(st.f_frsize) : static_cast<uint64_t>(st.f_bsize);
            snap.disk_total = static_cast<uint64_t>(st.f_blocks) * bsize;
            snap.disk_free = static_cast<uint64_t>(st.f_bavail) * bsize;
            snap.disk_used = (snap.disk_total >= snap.disk_free) ? (snap.disk_total - snap.disk_free) : 0;
            if (snap.disk_total > 0) {
                snap.disk_pct = std::clamp(static_cast<int>((static_cast<double>(snap.disk_used) * 100.0 / static_cast<double>(snap.disk_total)) + 0.5), 0, 100);
            }
        }
    }

    {
        std::ifstream upf("/proc/uptime");
        double up_s = 0.0;
        if (upf >> up_s && up_s >= 0.0) {
            snap.uptime_sec = static_cast<uint64_t>(up_s);
        }
    }

    for (const char* bat_name : {"BAT0", "BAT1", "BATT", "BATC"}) {
        std::string cap_path = std::string("/sys/class/power_supply/") + bat_name + "/capacity";
        std::ifstream capf(cap_path);
        int cap = -1;
        if (capf >> cap && cap >= 0 && cap <= 100) {
            snap.has_battery = true;
            snap.battery_level = cap;
            std::string st_path = std::string("/sys/class/power_supply/") + bat_name + "/status";
            std::ifstream stf(st_path);
            std::string st_str;
            if (stf) std::getline(stf, st_str);
            while (!st_str.empty() && (st_str.back() == '\r' || st_str.back() == '\n' || st_str.back() == ' ')) {
                st_str.pop_back();
            }
            if (st_str.empty()) st_str = "Present";
            snap.battery_status = st_str;
            std::string low = st_str;
            std::transform(low.begin(), low.end(), low.begin(), [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
            snap.battery_charging = (low == "charging" || low == "full");
            break;
        }
    }
#endif
    return snap;
}

}  // namespace

std::string Win32WebView2Host::handleWebRpcMessage(const std::string& rpc_json) {
    std::string id = jsonExtractString(rpc_json, "id").value_or("0");
    std::string method = jsonExtractString(rpc_json, "method").value_or("");

    if (custom_rpc_cb_) {
        auto custom_resp = custom_rpc_cb_(method, id, rpc_json);
        if (custom_resp.has_value()) {
            return *custom_resp;
        }
    }

    if (method == "get_host_info") {
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"role\": \"" << (config_.role == AppRole::NetworkScheduler ? "scheduler" : "client") << "\", "
            << "\"app_version\": \"" << jsonEscape(config_.app_version) << "\", "
            << "\"data_dir\": \"" << jsonEscape(dataDirName()) << "\", "
            << "\"virtual_host\": \"" << jsonEscape(virtualHostName()) << "\", "
            << "\"installer_prefix\": \"" << jsonEscape(installerPrefix()) << "\", "
            << "\"relaunch_exe\": \"" << jsonEscape(relaunchExeName()) << "\", "
            << "\"proto_ver\": \"3.0\", "
            << "\"tcp_port\": " << transport_.activeTcpPort() << ", "
            << "\"session_port\": " << transport_.activeSessionPort() << ", "
            << "\"udp_beacon_port\": " << transport_.activeUdpBeaconPort() << ", "
            << "\"udp_bypass_port\": " << transport_.activeUdpBypassPort() << ", "
            << "\"native_dlls\": " << hardware_.loadedDllCount() << ", "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\"}";
        return oss.str();
    }

    if (method == "get_license_state") {
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\", "
            << "\"max_seats\": " << lic.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(lic.expires_at) << "\", "
            << "\"license_key\": \"" << jsonEscape(lic.license_key) << "\", "
            << "\"valid\": " << (lic.valid ? "true" : "false") << ", "
            << "\"message\": \"" << jsonEscape(lic.status_message) << "\"}";
        return oss.str();
    }

    if (method == "activate_license") {
        std::string key = jsonExtractString(rpc_json, "license_key").value_or("");
        auto info = license_.activateLicenseKey(key);
        if (info.valid) {
            license_.saveToFile(config_.license_file);
        }
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": " << (info.valid ? "true" : "false") << ", "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(info.tier_name) << "\", "
            << "\"max_seats\": " << info.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(info.expires_at) << "\", "
            << "\"license_key\": \"" << jsonEscape(info.license_key) << "\", "
            << "\"message\": \"" << jsonEscape(info.status_message) << "\"}";
        return oss.str();
    }

    if (method == "reset_to_trial") {
        license_.resetToTrial();
        license_.saveToFile(config_.license_file);
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\", "
            << "\"max_seats\": " << lic.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(lic.expires_at) << "\", "
            << "\"message\": \"" << jsonEscape(lic.status_message) << "\"}";
        return oss.str();
    }

    if (method == "generate_demo_license") {
        std::string tier_str = jsonExtractString(rpc_json, "tier").value_or("PRO");
        LicenseTier tier = LicenseTier::Pro;
        uint32_t seats = 50;
        if (tier_str == "ENTERPRISE") {
            tier = LicenseTier::Enterprise;
            seats = 0;
        } else if (tier_str == "TRIAL") {
            tier = LicenseTier::Trial;
            seats = 5;
        }
        std::string key = license_.generateSignedLicenseKey(tier, seats, "20271231", license_.deviceHwid());
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, \"license_key\": \"" << jsonEscape(key) << "\"}";
        return oss.str();
    }

    if (method == "get_replay_metrics") {
        const auto& rg = transport_.replayGuard();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"proto_ver\": \"3.0\", "
            << "\"cached_nonces\": " << rg.cachedNonceCount() << ", "
            << "\"blocked_replays\": " << rg.blockedReplayCount() << ", "
            << "\"blocked_invalid_hmac\": " << rg.blockedInvalidHmacCount() << "}";
        return oss.str();
    }

    if (method == "simulate_replay_test") {
        std::string scenario = jsonExtractString(rpc_json, "scenario").value_or("replay");
        auto& rg = transport_.replayGuardMutable();
        std::string secret = transport_.siteSecret();
        int64_t now = CryptoV3::currentUtcSeconds();
        VerifyResult res;

        if (scenario == "downgrade_v2") {
            std::string wire = "{\"proto_ver\": \"2.9.2\", \"msg_id\": \"" + CryptoV3::generateNonceHex(16) +
                               "\", \"timestamp\": " + std::to_string(now) +
                               ", \"cipher_payload\": \"abcd\", \"hmac\": \"" + std::string(64, 'a') + "\"}";
            res = rg.verifyAndUnseal(wire, secret, &now);
        } else if (scenario == "bad_hmac") {
            auto env = CryptoV3::buildEnvelope("{\"cmd\":\"alarm\"}", secret, license_.deviceHwid(), "127.0.0.1", now);
            env.hmac[0] = (env.hmac[0] == 'a') ? 'b' : 'a';
            res = rg.verifyAndUnseal(CryptoV3::serializeEnvelopeJson(env), secret, &now);
        } else {
            auto env = CryptoV3::buildEnvelope("{\"cmd\":\"alarm\"}", secret, license_.deviceHwid(), "127.0.0.1", now);
            std::string wire = CryptoV3::serializeEnvelopeJson(env);
            (void)rg.verifyAndUnseal(wire, secret, &now);
            res = rg.verifyAndUnseal(wire, secret, &now);
        }

        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": " << (!res.ok ? "true" : "false") << ", "
            << "\"blocked_reason\": \"" << jsonEscape(res.error_message) << "\", "
            << "\"cached_nonces\": " << rg.cachedNonceCount() << ", "
            << "\"blocked_replays\": " << rg.blockedReplayCount() << ", "
            << "\"blocked_invalid_hmac\": " << rg.blockedInvalidHmacCount() << "}";
        return oss.str();
    }

    if (method == "get_system_telemetry") {
        auto s = collectSystemTelemetry();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"cpu_pct\": " << s.cpu_pct << ", "
            << "\"mem_total\": " << s.mem_total << ", "
            << "\"mem_free\": " << s.mem_free << ", "
            << "\"mem_used\": " << s.mem_used << ", "
            << "\"mem_pct\": " << s.mem_pct << ", "
            << "\"disk_total\": " << s.disk_total << ", "
            << "\"disk_free\": " << s.disk_free << ", "
            << "\"disk_used\": " << s.disk_used << ", "
            << "\"disk_pct\": " << s.disk_pct << ", "
            << "\"uptime_sec\": " << s.uptime_sec << ", "
            << "\"network_online\": " << (s.network_online ? "true" : "false") << ", "
            << "\"has_battery\": " << (s.has_battery ? "true" : "false") << ", "
            << "\"battery_level\": " << s.battery_level << ", "
            << "\"battery_charging\": " << (s.battery_charging ? "true" : "false") << ", "
            << "\"battery_status\": \"" << jsonEscape(s.battery_status) << "\", "
            << "\"platform\": \"" << jsonEscape(s.platform) << "\"}";
        return oss.str();
    }

    if (method == "get_site_secret_status") {
        std::string sec = transport_.siteSecret();
        std::string fp = CryptoV3::sha256Hex("fp:" + sec).substr(0, 12);
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"configured\": " << (sec.size() >= 8 ? "true" : "false") << ", "
            << "\"secret_length\": " << sec.size() << ", "
            << "\"fingerprint\": \"" << jsonEscape(fp) << "\"}";
        return oss.str();
    }

    if (method == "set_site_secret") {
        std::string next_secret = jsonExtractString(rpc_json, "site_secret").value_or("");
        if (next_secret.size() < 8) {
            return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Site secret must be at least 8 characters\"}";
        }
        transport_.setSiteSecret(next_secret);
        transport_.disconnectAllSessions();
        saveSiteSecret(dataDirName(), next_secret);
        std::string fp = CryptoV3::sha256Hex("fp:" + next_secret).substr(0, 12);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"fingerprint\": \"" + jsonEscape(fp) + "\", \"message\": \"Site secret updated\"}";
    }

    if (method == "set_always_on_top") {
        bool enabled = jsonExtractBool(rpc_json, "enabled").value_or(false);
        setAlwaysOnTop(enabled);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"always_on_top\": " +
               std::string(enabled ? "true" : "false") + "}";
    }

    if (method == "get_auto_start") {
        bool enabled = getAutoStartEnabled(dataDirName());
#ifdef _WIN32
        bool supported = true;
#else
        bool supported = false;
#endif
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"enabled\": " +
               std::string(enabled ? "true" : "false") + ", \"supported\": " +
               std::string(supported ? "true" : "false") + "}";
    }

    if (method == "set_auto_start") {
        bool req_enabled = jsonExtractBool(rpc_json, "enabled").value_or(false);
        bool tray = jsonExtractBool(rpc_json, "start_in_tray").value_or(true);
        bool ok = setAutoStartEnabled(dataDirName(), req_enabled, tray);
        bool actual = getAutoStartEnabled(dataDirName());
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"enabled\": " + std::string(actual ? "true" : "false") + "}";
    }

    if (method == "lock_workstation") {
        bool ok = hardware_.lockWorkstation();
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") + "}";
    }

    if (method == "get_system_idle_ms") {
        uint64_t idle_ms = hardware_.getSystemIdleMs();
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"idle_ms\": " +
               std::to_string(idle_ms) + "}";
    }

    if (method == "set_display_brightness") {
        int pct = static_cast<int>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "percent").value_or(50), 0, 100));
        bool ok = hardware_.setHardwareBrightness(pct);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"percent\": " + std::to_string(pct) + "}";
    }

    if (method == "set_system_mute") {
        bool muted = jsonExtractBool(rpc_json, "muted").value_or(true);
        bool ok = hardware_.setMasterMute(muted);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"muted\": " + std::string(muted ? "true" : "false") + "}";
    }

    if (method == "set_sleep_prevention") {
        bool prevent = jsonExtractBool(rpc_json, "prevent_sleep").value_or(true);
        bool keep_display = jsonExtractBool(rpc_json, "keep_display").value_or(false);
        bool ok = hardware_.setSleepPrevention(prevent, keep_display);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"prevent_sleep\": " + std::string(prevent ? "true" : "false") + "}";
    }

    if (method == "window_action") {
        std::string action = jsonExtractString(rpc_json, "action").value_or("show");
#ifdef _WIN32
        if (active_hwnd_) {
            HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
            if (action == "minimize") {
                ShowWindow(hwnd, config_.minimize_to_tray ? SW_HIDE : SW_MINIMIZE);
            } else if (action == "hide_to_tray") {
                ShowWindow(hwnd, SW_HIDE);
            } else if (action == "maximize" || action == "toggle_maximize") {
                ShowWindow(hwnd, IsZoomed(hwnd) ? SW_RESTORE : SW_MAXIMIZE);
            } else if (action == "restore") {
                if (IsIconic(hwnd)) {
                    ShowWindow(hwnd, SW_RESTORE);
                } else {
                    ShowWindow(hwnd, SW_SHOW);
                }
                SetForegroundWindow(hwnd);
            } else {
                ShowWindow(hwnd, SW_SHOW);
                SetForegroundWindow(hwnd);
            }
        }
#else
        (void)action;
#endif
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
    }

    if (method == "show_tray_notification") {
        std::string title = jsonExtractString(rpc_json, "title").value_or(config_.app_title);
        std::string msg = jsonExtractString(rpc_json, "message").value_or("");
        bool warn = jsonExtractBool(rpc_json, "warning").value_or(false);
        if (!msg.empty()) {
            showTrayNotification(title, msg, warn);
        }
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
    }

    if (method == "send_v3_command") {
        std::string target_ip = jsonExtractString(rpc_json, "target_ip").value_or("127.0.0.1");
        uint16_t port = static_cast<uint16_t>(jsonExtractInt64(rpc_json, "port").value_or(config_.tcp_port));
        std::string action = jsonExtractString(rpc_json, "action").value_or("alarm");

        auto quota = license_.enforceSeatQuota(1);
        if (!quota.allowed) {
            return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"" + jsonEscape(quota.reason) + "\"}";
        }

        std::string payload = "{\"type\": \"command\", \"cmd\": \"" + jsonEscape(action) + "\"}";
        auto res = transport_.sendTcpCommandV3(target_ip, port, payload);
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": " << (res.ok ? "true" : "false") << ", "
            << "\"ip\": \"" << jsonEscape(res.ip) << "\", "
            << "\"elapsed_ms\": " << res.elapsed_ms << ", "
            << "\"message\": \"" << jsonEscape(res.message) << "\"}";
        return oss.str();
    }

    if (method == "wol_staggered") {
        std::string mac = jsonExtractString(rpc_json, "mac").value_or("");
        bool ok = NetV3Transport::sendWolMagicPacket(mac);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + (ok ? "true" : "false") +
               ", \"message\": \"" + (ok ? "WOL 102B magic packet transmitted" : "Invalid MAC or socket error") + "\"}";
    }

    if (method == "show_rule_modal_30s") {
        std::string rule = jsonExtractString(rpc_json, "rule_name").value_or("Scheduled Rule");
        std::string mode = jsonExtractString(rpc_json, "action_mode").value_or("alarm");
        showRuleNotificationModal30s(rule, mode, 30);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"message\": \"30s notification modal dispatched\"}";
    }

    if (method == "native_power_action") {
        std::string action = jsonExtractString(rpc_json, "action").value_or("alarm");
        int grace = static_cast<int>(jsonExtractInt64(rpc_json, "grace_sec").value_or(0));
        bool force_close = jsonExtractBool(rpc_json, "force_close").value_or(true);
        bool ok = (action == "cancel")
            ? hardware_.cancelScheduledPower()
            : hardware_.executePowerAction(action, grace, force_close);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + (ok ? "true" : "false") + "}";
    }

    if (method == "check_for_updates") {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", config_.app_version, installerPrefix()
        );
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", "
            << "\"ok\": " << (rel.ok ? "true" : "false") << ", "
            << "\"update_available\": " << (rel.update_available ? "true" : "false") << ", "
            << "\"role\": \"" << (config_.role == AppRole::NetworkScheduler ? "scheduler" : "client") << "\", "
            << "\"asset_prefix\": \"" << jsonEscape(installerPrefix()) << "\", "
            << "\"current_version\": \"" << jsonEscape(rel.current_version) << "\", "
            << "\"latest_tag\": \"" << jsonEscape(rel.latest_tag) << "\", "
            << "\"release_name\": \"" << jsonEscape(rel.release_name) << "\", "
            << "\"published_at\": \"" << jsonEscape(rel.published_at) << "\", "
            << "\"html_url\": \"" << jsonEscape(rel.html_url) << "\", "
            << "\"download_url\": \"" << jsonEscape(rel.download_url) << "\", "
            << "\"installer_filename\": \"" << jsonEscape(rel.installer_filename) << "\", "
            << "\"expected_sha256\": \"" << jsonEscape(rel.expected_sha256) << "\", "
            << "\"body\": \"" << jsonEscape(rel.body) << "\", "
            << "\"message\": \"" << jsonEscape(rel.error_message) << "\"}";
        return oss.str();
    }

    if (method == "perform_self_update") {
        SelfUpdateRequest req;
        req.tag_name = jsonExtractString(rpc_json, "tag_name").value_or("v" + config_.app_version);
        req.download_url = jsonExtractString(rpc_json, "download_url").value_or("");
        req.installer_filename = jsonExtractString(rpc_json, "installer_filename").value_or("");
        req.expected_sha256 = jsonExtractString(rpc_json, "expected_sha256").value_or("");
        req.asset_prefix = installerPrefix();
        req.current_version = config_.app_version;
        req.relaunch_app = relaunchExeName();
        req.user_confirmed = jsonExtractBool(rpc_json, "user_confirmed").value_or(false);
        req.silent_install = jsonExtractBool(rpc_json, "silent_install").value_or(true);
        req.show_native_confirm = jsonExtractBool(rpc_json, "show_native_confirm").value_or(false);
        req.skip_launch_for_test = false;

        const std::string updates_dir = writableDataPath("updates", dataDirName());

        void* parent_hwnd = nullptr;
#ifdef _WIN32
        parent_hwnd = active_hwnd_;
#endif
        auto res = SelfUpdater::performSelfUpdate(req, updates_dir, parent_hwnd);
        if (res.restarted_to_installer) {
            update_exit_requested_ = true;
#ifdef _WIN32
            if (active_hwnd_) {
                PostMessageW(reinterpret_cast<HWND>(active_hwnd_), WM_SELF_UPDATE_EXIT, 0, 0);
            }
#endif
        }

        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", "
            << "\"ok\": " << (res.ok ? "true" : "false") << ", "
            << "\"user_declined\": " << (res.user_declined ? "true" : "false") << ", "
            << "\"restarted_to_installer\": " << (res.restarted_to_installer ? "true" : "false") << ", "
            << "\"stage\": \"" << jsonEscape(res.stage) << "\", "
            << "\"downloaded_path\": \"" << jsonEscape(res.downloaded_path) << "\", "
            << "\"sha256_hex\": \"" << jsonEscape(res.sha256_hex) << "\", "
            << "\"message\": \"" << jsonEscape(res.message) << "\"}";
        return oss.str();
    }

    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Unknown RPC method: " +
           jsonEscape(method) + "\"}";
}

void Win32WebView2Host::postEventToWebView(const std::string& event_json) {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (!hwnd || !IsWindow(hwnd) || event_json.empty()) {
        return;
    }
    auto* heap_payload = new std::string(event_json);
    if (!PostMessageW(hwnd, WM_POST_WEB_EVENT, 0, reinterpret_cast<LPARAM>(heap_payload))) {
        delete heap_payload;
    }
#else
    (void)event_json;
#endif
}

int Win32WebView2Host::runDesktopAppLoop() {
#ifdef _WIN32
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    HINSTANCE hInst = GetModuleHandleW(nullptr);

    MainWindowContext ctx;
    ctx.host = this;
    ctx.license = &license_;
    ctx.transport = &transport_;
    ctx.role = config_.role;
    ctx.app_title = config_.app_title;
    ctx.target_uri = resolveUiTargetUri(config_.ui_url, relaunchExeName());
    ctx.min_width = config_.min_width > 0
        ? config_.min_width
        : (config_.role == AppRole::NetworkScheduler ? 1024 : 760);
    ctx.min_height = config_.min_height > 0
        ? config_.min_height
        : (config_.role == AppRole::NetworkScheduler ? 680 : 560);
    ctx.minimize_to_tray = config_.minimize_to_tray;

    HICON app_icon = nullptr;
    bool custom_icon_loaded = false;
    {
        std::string exe_dir = executableDirectory();
        if (!exe_dir.empty()) {
            std::filesystem::path ico_path = fsPathFromUtf8(exe_dir) / L"PowerController.ico";
            std::error_code ec;
            if (std::filesystem::exists(ico_path, ec)) {
                app_icon = reinterpret_cast<HICON>(LoadImageW(
                    nullptr, ico_path.c_str(), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE
                ));
                if (app_icon) custom_icon_loaded = true;
            }
        }
        if (!app_icon) {
            app_icon = LoadIconW(nullptr, IDI_APPLICATION);
        }
    }

    HBRUSH bg_brush = CreateSolidBrush(RGB(238, 230, 216));
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.hInstance = hInst;
    wc.lpszClassName = (config_.role == AppRole::NetworkScheduler)
        ? L"PowerNetworkSchedulerV3HybridWnd"
        : L"PowerControllerV3HybridWnd";
    wc.hIcon = app_icon;
    wc.hIconSm = app_icon;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = bg_brush;
    wc.lpfnWndProc = [](HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) -> LRESULT {
        auto* c = reinterpret_cast<MainWindowContext*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        switch (msg) {
            case WM_CREATE: {
                auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
                c = reinterpret_cast<MainWindowContext*>(cs->lpCreateParams);
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(c));
                return 0;
            }
            case WM_SYSCOMMAND:
                if ((wp & 0xFFF0) == SC_MINIMIZE && c && c->host && c->host->isMinimizeToTray()) {
                    ShowWindow(hwnd, SW_HIDE);
                    return 0;
                }
                break;
            case WM_GETMINMAXINFO:
                if (c) {
                    auto* mmi = reinterpret_cast<MINMAXINFO*>(lp);
                    mmi->ptMinTrackSize.x = std::max(480, c->min_width);
                    mmi->ptMinTrackSize.y = std::max(400, c->min_height);
                    return 0;
                }
                break;
            case WM_SIZE:
                if (c) {
#if PC_HAS_WEBVIEW2_HEADER
                    if (c->wv_state.controller) {
                        RECT rc{};
                        GetClientRect(hwnd, &rc);
                        c->wv_state.controller->put_Bounds(rc);
                    }
#endif
                    if (c->fallback_label) {
                        RECT rc{};
                        GetClientRect(hwnd, &rc);
                        MoveWindow(c->fallback_label, 24, 24,
                                   std::max<LONG>(100, rc.right - 48),
                                   std::max<LONG>(80, rc.bottom - 48), TRUE);
                    }
                }
                return 0;
            case WM_WEBVIEW2_FALLBACK:
                renderFallbackLabel(hwnd, c);
                return 0;
            case WM_SELF_UPDATE_EXIT:
                if (c) {
                    c->exit_requested = true;
                    SetTimer(hwnd, ID_SELF_UPDATE_EXIT_TIMER, 450, nullptr);
                }
                return 0;
            case WM_TIMER:
                if (wp == ID_SELF_UPDATE_EXIT_TIMER && c) {
                    KillTimer(hwnd, ID_SELF_UPDATE_EXIT_TIMER);
                    c->exit_requested = true;
                    DestroyWindow(hwnd);
                }
                return 0;
            case WM_POST_WEB_EVENT: {
                auto* payload_ptr = reinterpret_cast<std::string*>(lp);
                std::unique_ptr<std::string> payload(payload_ptr);
#if PC_HAS_WEBVIEW2_HEADER
                if (payload && c && !c->wv_state.window_destroyed.load() && c->wv_state.webview) {
                    std::wstring wjson = toWide(*payload);
                    c->wv_state.webview->PostWebMessageAsJson(wjson.c_str());
                }
#else
                (void)payload;
#endif
                return 0;
            }
            case WM_UPDATE_TRAY_STATUS: {
                if (c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    std::wstring tip = buildTrayHeaderOrTipText(c->role, c->app_title, st);
                    NOTIFYICONDATAW nid{};
                    nid.cbSize = sizeof(nid);
                    nid.hWnd = hwnd;
                    nid.uID = 1001;
                    nid.uFlags = NIF_TIP;
                    wcsncpy_s(nid.szTip, tip.c_str(), _TRUNCATE);
                    Shell_NotifyIconW(NIM_MODIFY, &nid);
                }
                return 0;
            }
            case WM_SHOW_TRAY_BALLOON: {
                auto* payload = reinterpret_cast<TrayBalloonPayload*>(lp);
                if (payload) {
                    std::unique_ptr<TrayBalloonPayload> p(payload);
                    NOTIFYICONDATAW nid{};
                    nid.cbSize = sizeof(nid);
                    nid.hWnd = hwnd;
                    nid.uID = 1001;
                    nid.uFlags = NIF_INFO;
                    wcsncpy_s(nid.szInfoTitle, p->title.c_str(), _TRUNCATE);
                    wcsncpy_s(nid.szInfo, p->message.c_str(), _TRUNCATE);
                    nid.dwInfoFlags = p->is_warning ? NIIF_WARNING : NIIF_INFO;
                    Shell_NotifyIconW(NIM_MODIFY, &nid);
                }
                return 0;
            }
            case WM_FALLBACK_UPDATE_PROMPT: {
                auto* rel_ptr = reinterpret_cast<ReleaseManifest*>(lp);
                if (rel_ptr && c && c->host) {
                    std::unique_ptr<ReleaseManifest> rel(rel_ptr);
                    if (SelfUpdater::promptWin32UserConfirmation(
                            hwnd,
                            rel->current_version,
                            rel->latest_tag,
                            rel->installer_filename,
                            rel->body)) {
                        const AppRole role = (wp != 0) ? AppRole::NetworkScheduler : AppRole::ClientAgent;
                        SelfUpdateRequest req;
                        req.tag_name = rel->latest_tag;
                        req.download_url = rel->download_url;
                        req.installer_filename = rel->installer_filename;
                        req.expected_sha256 = rel->expected_sha256;
                        req.asset_prefix = defaultInstallerPrefixForRole(role);
                        req.current_version = rel->current_version;
                        req.relaunch_app = defaultRelaunchExeForRole(role);
                        req.user_confirmed = true;
                        req.silent_install = true;
                        auto upd = SelfUpdater::performSelfUpdate(
                            req, writableDataPath("updates", defaultDataDirForRole(role)), hwnd
                        );
                        if (upd.restarted_to_installer) {
                            c->exit_requested = true;
                            DestroyWindow(hwnd);
                        } else if (!upd.user_declined) {
                            std::wstring errMsg = toWide(upd.message);
                            MessageBoxW(hwnd, errMsg.c_str(), L"PowerController Self-Update", MB_OK | MB_ICONWARNING);
                        }
                    }
                }
                return 0;
            }
            case WM_TRAY_CALLBACK:
                if (lp == WM_LBUTTONDBLCLK || lp == WM_LBUTTONUP) {
                    if (IsIconic(hwnd)) {
                        ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                    }
                    SetForegroundWindow(hwnd);
                } else if (lp == WM_RBUTTONUP || lp == WM_CONTEXTMENU) {
                    POINT pt{};
                    GetCursorPos(&pt);
                    HMENU menu = CreatePopupMenu();
                    TrayStatus st = (c && c->host) ? c->host->trayStatusSnapshot() : TrayStatus{};
                    const bool ko = isTrayKoreanLang(st);

                    std::wstring header_txt = buildTrayHeaderOrTipText(c ? c->role : AppRole::ClientAgent, c ? c->app_title : "PowerController", st);
                    AppendMenuW(menu, MF_STRING | MF_GRAYED, IDM_TRAY_STATUS, header_txt.c_str());
                    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);

                    if (c && c->role == AppRole::ClientAgent) {
                        HMENU sub_shutdown = CreatePopupMenu();
                        HMENU sub_restart = CreatePopupMenu();
                        for (int i = 0; i < 6; ++i) {
                            wchar_t buf[64]{};
                            _snwprintf(buf, 63, ko ? L"%d분 후 종료" : L"Shutdown in %d min", kQuickTimerPresetsSec[i] / 60);
                            AppendMenuW(sub_shutdown, MF_STRING, IDM_TRAY_SHUTDOWN_BASE + i + 1, buf);
                            _snwprintf(buf, 63, ko ? L"%d분 후 재시작" : L"Restart in %d min", kQuickTimerPresetsSec[i] / 60);
                            AppendMenuW(sub_restart, MF_STRING, IDM_TRAY_RESTART_BASE + i + 1, buf);
                        }
                        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(sub_shutdown), ko ? L"빠른 예약 종료 ▶" : L"Quick Shutdown ▶");
                        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(sub_restart), ko ? L"빠른 예약 재시작 ▶" : L"Quick Restart ▶");
                        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);

                        if (st.timer_running) {
                            AppendMenuW(menu, MF_STRING, IDM_TRAY_PAUSE_RESUME, st.timer_paused ? (ko ? L"타이머 재개" : L"Resume Timer") : (ko ? L"타이머 일시정지" : L"Pause Timer"));
                            AppendMenuW(menu, MF_STRING, IDM_TRAY_CANCEL_TIMER, ko ? L"타이머 취소" : L"Cancel Timer");
                            AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                        }

                        AppendMenuW(menu, MF_STRING, IDM_TRAY_LOCK_NOW, ko ? L"즉시 잠금 (Lock)" : L"Lock Workstation Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_SLEEP_NOW, ko ? L"즉시 절전 (Sleep)" : L"Sleep Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_SHUTDOWN_NOW, ko ? L"즉시 PC 종료" : L"Shutdown PC Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_RESTART_NOW, ko ? L"즉시 PC 재시작" : L"Restart PC Now");
                        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                    }

                    AppendMenuW(menu, MF_STRING, IDM_TRAY_OPEN, ko ? L"제어 창 열기" : L"Open Control Window");
                    AppendMenuW(menu, MF_STRING, IDM_TRAY_HIDE, ko ? L"트레이로 최소화" : L"Minimize to Tray");
                    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                    AppendMenuW(menu, MF_STRING, IDM_TRAY_EXIT, ko ? L"서비스 종료 (Exit)" : L"Exit Commercial Service");

                    SetForegroundWindow(hwnd);
                    SetMenuDefaultItem(menu, IDM_TRAY_OPEN, FALSE);
                    TrackPopupMenu(menu, TPM_BOTTOMALIGN | TPM_LEFTALIGN | TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, nullptr);
                    PostMessageW(hwnd, WM_NULL, 0, 0); // KB135788 menu dismissal fix
                    DestroyMenu(menu);
                }
                return 0;
            case WM_COMMAND: {
                UINT id = LOWORD(wp);
                if (id == IDM_TRAY_OPEN) {
                    if (IsIconic(hwnd)) {
                        ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                    }
                    SetForegroundWindow(hwnd);
                } else if (id == IDM_TRAY_HIDE) {
                    ShowWindow(hwnd, SW_HIDE);
                } else if (id == IDM_TRAY_EXIT && c) {
                    c->exit_requested = true;
                    DestroyWindow(hwnd);
                } else if (id == IDM_TRAY_PAUSE_RESUME && c && c->host) {
                    c->host->dispatchTrayAction({ "toggle_pause", "", 0 });
                } else if (id == IDM_TRAY_CANCEL_TIMER && c && c->host) {
                    c->host->dispatchTrayAction({ "cancel_timer", "", 0 });
                } else if (id == IDM_TRAY_LOCK_NOW && c && c->host) {
                    c->host->dispatchTrayAction({ "lock", "lock", 0 });
                } else if (id == IDM_TRAY_SLEEP_NOW && c && c->host) {
                    c->host->dispatchTrayAction({ "immediate_power", "sleep", 0 });
                } else if (id == IDM_TRAY_SHUTDOWN_NOW && c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    bool ko = isTrayKoreanLang(st);
                    HWND owner = IsWindowVisible(hwnd) ? hwnd : nullptr;
                    UINT mb_flags = MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | (owner ? 0U : MB_TOPMOST);
                    if (MessageBoxW(owner, ko ? L"정말로 지금 PC를 종료하시겠습니까?" : L"Are you sure you want to shutdown now?", ko ? L"종료 확인" : L"Confirm Shutdown", mb_flags) == IDYES) {
                        c->host->dispatchTrayAction({ "immediate_power", "shutdown", 0 });
                    }
                } else if (id == IDM_TRAY_RESTART_NOW && c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    bool ko = isTrayKoreanLang(st);
                    HWND owner = IsWindowVisible(hwnd) ? hwnd : nullptr;
                    UINT mb_flags = MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | (owner ? 0U : MB_TOPMOST);
                    if (MessageBoxW(owner, ko ? L"정말로 지금 PC를 재시작하시겠습니까?" : L"Are you sure you want to restart now?", ko ? L"재시작 확인" : L"Confirm Restart", mb_flags) == IDYES) {
                        c->host->dispatchTrayAction({ "immediate_power", "reboot", 0 });
                    }
                } else if (id >= IDM_TRAY_SHUTDOWN_BASE + 1 && id <= IDM_TRAY_SHUTDOWN_BASE + 6 && c && c->host) {
                    int idx = static_cast<int>(id - IDM_TRAY_SHUTDOWN_BASE - 1);
                    int sec = kQuickTimerPresetsSec[idx];
                    c->host->dispatchTrayAction({ "quick_timer", "shutdown", sec });
                } else if (id >= IDM_TRAY_RESTART_BASE + 1 && id <= IDM_TRAY_RESTART_BASE + 6 && c && c->host) {
                    int idx = static_cast<int>(id - IDM_TRAY_RESTART_BASE - 1);
                    int sec = kQuickTimerPresetsSec[idx];
                    c->host->dispatchTrayAction({ "quick_timer", "reboot", sec });
                }
                return 0;
            }
            case WM_CLOSE:
                if (c && !c->exit_requested && c->host && c->host->isMinimizeToTray()) {
                    ShowWindow(hwnd, SW_HIDE);
                    return 0;
                }
                DestroyWindow(hwnd);
                return 0;
            case WM_DESTROY:
#if PC_HAS_WEBVIEW2_HEADER
                if (c) {
                    c->wv_state.window_destroyed.store(true);
                    if (c->wv_state.webview) {
                        c->wv_state.webview->Release();
                        c->wv_state.webview = nullptr;
                    }
                    if (c->wv_state.controller) {
                        c->wv_state.controller->Close();
                        c->wv_state.controller->Release();
                        c->wv_state.controller = nullptr;
                    }
                }
#endif
                PostQuitMessage(0);
                return 0;
        }
        return DefWindowProcW(hwnd, msg, wp, lp);
    };
    RegisterClassExW(&wc);

    const int default_w = (config_.role == AppRole::NetworkScheduler) ? 1280 : 860;
    const int default_h = (config_.role == AppRole::NetworkScheduler) ? 820 : 630;
    int init_w = (config_.initial_width > 0) ? config_.initial_width : default_w;
    int init_h = (config_.initial_height > 0) ? config_.initial_height : default_h;
    int init_x = CW_USEDEFAULT;
    int init_y = CW_USEDEFAULT;

    RECT wa{};
    if (SystemParametersInfoW(SPI_GETWORKAREA, 0, &wa, 0)) {
        const int wa_w = std::max<int>(640, wa.right - wa.left);
        const int wa_h = std::max<int>(480, wa.bottom - wa.top);
        init_w = std::min(init_w, wa_w - 24);
        init_h = std::min(init_h, wa_h - 24);
        init_x = wa.left + std::max<int>(0, (wa_w - init_w) / 2);
        init_y = wa.top + std::max<int>(0, (wa_h - init_h) / 2);
    }

    std::wstring wTitle = toWide(config_.app_title);
    HWND hwnd = CreateWindowExW(
        config_.always_on_top ? WS_EX_TOPMOST : 0, wc.lpszClassName, wTitle.c_str(),
        WS_OVERLAPPEDWINDOW,
        init_x, init_y, init_w, init_h,
        nullptr, nullptr, hInst, &ctx
    );
    if (!hwnd) {
        UnregisterClassW(wc.lpszClassName, hInst);
        if (bg_brush) DeleteObject(bg_brush);
        if (custom_icon_loaded && app_icon) DestroyIcon(app_icon);
        CoUninitialize();
        return 1;
    }
    active_hwnd_ = hwnd;

    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = hwnd;
    nid.uID = 1001;
    nid.uFlags = NIF_ICON | NIF_TIP | NIF_MESSAGE;
    nid.uCallbackMessage = WM_TRAY_CALLBACK;
    nid.hIcon = app_icon ? app_icon : LoadIconW(nullptr, IDI_APPLICATION);
    wcsncpy_s(nid.szTip, wTitle.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_ADD, &nid);

    bool webview_attached = false;

#if PC_HAS_WEBVIEW2_HEADER
    std::string exe_dir = executableDirectory();
    HMODULE wv2 = nullptr;
    if (!exe_dir.empty()) {
        std::filesystem::path loader = fsPathFromUtf8(exe_dir) / L"WebView2Loader.dll";
        wv2 = LoadLibraryW(loader.c_str());
    }
    if (!wv2) {
        wv2 = LoadLibraryW(L"WebView2Loader.dll");
    }
    if (wv2) {
        using FnCreateEnv = HRESULT(__stdcall*)(
            PCWSTR,
            PCWSTR,
            ICoreWebView2EnvironmentOptions*,
            ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*
        );
        auto fnCreate = reinterpret_cast<FnCreateEnv>(
            GetProcAddress(wv2, "CreateCoreWebView2EnvironmentWithOptions")
        );
        if (fnCreate) {
            ctx.wv_state.hwnd = hwnd;
            ctx.wv_state.host = this;
            ctx.wv_state.target_uri = toWide(ctx.target_uri);
            ctx.wv_state.virtual_host = toWide(virtualHostName());
            ctx.wv_state.role = config_.role;
            std::wstring user_data_folder = toWide(writableDataPath("WebView2Cache", dataDirName()));
            auto* env_handler = new EnvCompletedHandler(&ctx.wv_state);
            HRESULT hr = fnCreate(nullptr, user_data_folder.c_str(), nullptr, env_handler);
            env_handler->Release();
            if (SUCCEEDED(hr)) {
                webview_attached = true;
            }
        }
    }
#endif

    if (!webview_attached) {
        renderFallbackLabel(hwnd, &ctx);
        // When WebView2 Runtime is unavailable, check updates in background and ask user via Win32 confirmation dialog
        const std::string ver = config_.app_version;
        const std::string prefix = installerPrefix();
        const WPARAM role_flag = (config_.role == AppRole::NetworkScheduler) ? 1 : 0;
        std::thread([hwnd, ver, prefix, role_flag]() {
            auto rel = SelfUpdater::checkLatestRelease("AhBiYout-all", "PowerController", ver, prefix);
            if (rel.ok && rel.update_available && IsWindow(hwnd)) {
                auto* heap_rel = new ReleaseManifest(std::move(rel));
                if (!PostMessageW(hwnd, WM_FALLBACK_UPDATE_PROMPT, role_flag, reinterpret_cast<LPARAM>(heap_rel))) {
                    delete heap_rel;
                }
            }
        }).detach();
    }

    ShowWindow(hwnd, config_.start_minimized_to_tray ? SW_HIDE : SW_SHOW);
    UpdateWindow(hwnd);
    if (config_.start_minimized_to_tray) {
        const bool ko = isTrayKoreanLang(trayStatusSnapshot());
        showTrayNotification(
            config_.app_title,
            ko ? "서비스가 시스템 트레이에서 실행 중입니다. 아이콘을 더블클릭하여 제어 창을 열 수 있습니다."
               : "Service is running in system tray. Double-click the tray icon to open.",
            false
        );
    }

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    active_hwnd_ = nullptr;
    Shell_NotifyIconW(NIM_DELETE, &nid);
    UnregisterClassW(wc.lpszClassName, hInst);
    if (bg_brush) DeleteObject(bg_brush);
    if (custom_icon_loaded && app_icon) DestroyIcon(app_icon);
    CoUninitialize();
    return static_cast<int>(msg.wParam);
#else
    return 0;
#endif
}

}  // namespace pc_v3
