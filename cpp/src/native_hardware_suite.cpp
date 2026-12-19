#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
#include <cstdio>
#include <filesystem>
#include <string>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <winreg.h>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "advapi32.lib")
#endif

namespace pc_v3 {

#ifdef _WIN32
namespace {

std::wstring toWide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
    return w;
}

std::filesystem::path fsPathFromUtf8(const std::string& utf8) {
    return std::filesystem::path(toWide(utf8));
}

}  // namespace
#endif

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

}  // namespace pc_v3
