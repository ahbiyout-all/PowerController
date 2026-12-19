/*
 * sys_power_hook.cpp
 * PowerController Pure Custom Native Session & Hardware Power Monitor (순수 창작 세션 훅 및 전원 감시 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - Real-time Windows session change notification hook (WTSRegisterSessionNotification)
 *  - Instant detection of screen lock (Win + L), unlock, and session state changes
 *  - Hardware Battery & UPS status query (GetSystemPowerStatus) with zero CPU overhead
 *  - Uses RAII ScopedCsLock & std::array while preserving exact extern "C" ABI
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <array>
#include <atomic>
#include <cstring>

#define POWERHOOK_API extern "C" __declspec(dllexport)

#ifndef WM_WTSSESSION_CHANGE
#define WM_WTSSESSION_CHANGE 0x02B1
#endif

#ifndef WTS_CONSOLE_CONNECT
#define WTS_CONSOLE_CONNECT        0x1
#define WTS_CONSOLE_DISCONNECT     0x2
#define WTS_REMOTE_CONNECT         0x3
#define WTS_REMOTE_DISCONNECT      0x4
#define WTS_SESSION_LOGON          0x5
#define WTS_SESSION_LOGOFF         0x6
#define WTS_SESSION_LOCK           0x7
#define WTS_SESSION_UNLOCK         0x8
#define WTS_SESSION_REMOTE_CONTROL 0x9
#endif

#ifndef NOTIFY_FOR_THIS_SESSION
#define NOTIFY_FOR_THIS_SESSION 0
#endif

namespace {

typedef BOOL (WINAPI *pfnWTSRegisterSessionNotification)(HWND, DWORD);
typedef BOOL (WINAPI *pfnWTSUnRegisterSessionNotification)(HWND);

class ScopedCsLock {
public:
    explicit ScopedCsLock(CRITICAL_SECTION& cs) noexcept : cs_(cs) {
        EnterCriticalSection(&cs_);
    }
    ~ScopedCsLock() noexcept {
        LeaveCriticalSection(&cs_);
    }
    ScopedCsLock(const ScopedCsLock&) = delete;
    ScopedCsLock& operator=(const ScopedCsLock&) = delete;

private:
    CRITICAL_SECTION& cs_;
};

constexpr int kSessionEventQueueSize = 64;

struct SessionEvent {
    int event_type;
    int session_id;
};

pfnWTSRegisterSessionNotification g_pfnWTSRegister = nullptr;
pfnWTSUnRegisterSessionNotification g_pfnWTSUnRegister = nullptr;
HMODULE g_hWtsLib = nullptr;

std::array<SessionEvent, kSessionEventQueueSize> g_EventQueue{};
int g_QueueHead = 0;
int g_QueueTail = 0;
int g_QueueCount = 0;
CRITICAL_SECTION g_csSession;
BOOL g_csInitialized = FALSE;

std::atomic<int> g_LastSessionEvent{0};
std::atomic<bool> g_IsSessionLocked{false};

HANDLE g_hWorkerThread = nullptr;
DWORD g_WorkerThreadId = 0;
HWND g_hMsgWnd = nullptr;
std::atomic<bool> g_HookRunning{false};
HANDLE g_hInitEvent = nullptr;

void EnsureCSInitialized() noexcept {
    if (!g_csInitialized) {
        InitializeCriticalSection(&g_csSession);
        g_csInitialized = TRUE;
    }
}

void InitWtsFunctions() noexcept {
    if (g_hWtsLib == nullptr) {
        g_hWtsLib = LoadLibraryA("wtsapi32.dll");
        if (g_hWtsLib != nullptr) {
            g_pfnWTSRegister = reinterpret_cast<pfnWTSRegisterSessionNotification>(
                GetProcAddress(g_hWtsLib, "WTSRegisterSessionNotification"));
            g_pfnWTSUnRegister = reinterpret_cast<pfnWTSUnRegisterSessionNotification>(
                GetProcAddress(g_hWtsLib, "WTSUnRegisterSessionNotification"));
        }
    }
}

LRESULT CALLBACK SessionHookWndProc(HWND hWnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    if (msg == WM_WTSSESSION_CHANGE) {
        const int evType = static_cast<int>(wParam);
        const int sessId = static_cast<int>(lParam);

        g_LastSessionEvent.store(evType, std::memory_order_relaxed);
        if (evType == WTS_SESSION_LOCK) {
            g_IsSessionLocked.store(true, std::memory_order_relaxed);
        } else if (evType == WTS_SESSION_UNLOCK) {
            g_IsSessionLocked.store(false, std::memory_order_relaxed);
        }

        EnsureCSInitialized();
        ScopedCsLock lock(g_csSession);
        if (g_QueueCount >= kSessionEventQueueSize) {
            g_QueueHead = (g_QueueHead + 1) % kSessionEventQueueSize;
            --g_QueueCount;
        }
        g_EventQueue[static_cast<std::size_t>(g_QueueTail)] = SessionEvent{evType, sessId};
        g_QueueTail = (g_QueueTail + 1) % kSessionEventQueueSize;
        ++g_QueueCount;
        return 0;
    }
    return DefWindowProc(hWnd, msg, wParam, lParam);
}

DWORD WINAPI SessionHookThreadWorker(LPVOID /*lpParam*/) {
    InitWtsFunctions();

    HINSTANCE hInstance = GetModuleHandle(nullptr);
    const char* className = "PowerController_SessionHookClass";

    WNDCLASSEXA wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = SessionHookWndProc;
    wc.hInstance = hInstance;
    wc.lpszClassName = className;

    const ATOM regAtom = RegisterClassExA(&wc);
    if (regAtom == 0 && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
        g_HookRunning.store(false, std::memory_order_release);
        if (g_hInitEvent != nullptr) {
            SetEvent(g_hInitEvent);
        }
        return 1;
    }

    HWND hWnd = CreateWindowExA(
        0,
        className,
        "PowerSessionHookWindow",
        0, 0, 0, 0, 0,
        HWND_MESSAGE,
        nullptr,
        hInstance,
        nullptr
    );

    if (hWnd == nullptr) {
        UnregisterClassA(className, hInstance);
        g_HookRunning.store(false, std::memory_order_release);
        if (g_hInitEvent != nullptr) {
            SetEvent(g_hInitEvent);
        }
        return 1;
    }

    g_hMsgWnd = hWnd;

    if (g_pfnWTSRegister != nullptr) {
        g_pfnWTSRegister(hWnd, NOTIFY_FOR_THIS_SESSION);
    }

    g_HookRunning.store(true, std::memory_order_release);
    if (g_hInitEvent != nullptr) {
        SetEvent(g_hInitEvent);
    }

    MSG msg{};
    while (GetMessage(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessage(&msg);
    }

    if (g_pfnWTSUnRegister != nullptr && g_hMsgWnd != nullptr) {
        g_pfnWTSUnRegister(g_hMsgWnd);
    }

    if (g_hMsgWnd != nullptr) {
        DestroyWindow(g_hMsgWnd);
        g_hMsgWnd = nullptr;
    }

    UnregisterClassA(className, hInstance);
    g_HookRunning.store(false, std::memory_order_release);
    return 0;
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    switch (fdwReason) {
        case DLL_PROCESS_ATTACH:
            DisableThreadLibraryCalls(hinstDLL);
            EnsureCSInitialized();
            break;
        case DLL_PROCESS_DETACH:
            if (lpvReserved == nullptr) {
                if (g_HookRunning.load(std::memory_order_acquire)) {
                    if (g_WorkerThreadId != 0) {
                        PostThreadMessage(g_WorkerThreadId, WM_QUIT, 0, 0);
                    }
                    if (g_hWorkerThread != nullptr) {
                        WaitForSingleObject(g_hWorkerThread, 1000);
                        CloseHandle(g_hWorkerThread);
                        g_hWorkerThread = nullptr;
                    }
                }
                if (g_csInitialized) {
                    DeleteCriticalSection(&g_csSession);
                    g_csInitialized = FALSE;
                }
                if (g_hWtsLib != nullptr) {
                    FreeLibrary(g_hWtsLib);
                    g_hWtsLib = nullptr;
                }
            }
            break;
    }
    return TRUE;
}

/* --------------------------------------------------------------------------
 * Exported C ABI Functions
 * -------------------------------------------------------------------------- */

POWERHOOK_API BOOL NativeStartSessionHook(void) {
    EnsureCSInitialized();

    if (g_HookRunning.load(std::memory_order_acquire)) {
        return TRUE;
    }

    {
        ScopedCsLock lock(g_csSession);
        g_QueueHead = 0;
        g_QueueTail = 0;
        g_QueueCount = 0;
    }

    g_hInitEvent = CreateEvent(nullptr, FALSE, FALSE, nullptr);

    g_hWorkerThread = CreateThread(
        nullptr,
        0,
        SessionHookThreadWorker,
        nullptr,
        0,
        &g_WorkerThreadId
    );

    if (g_hWorkerThread == nullptr) {
        if (g_hInitEvent != nullptr) {
            CloseHandle(g_hInitEvent);
            g_hInitEvent = nullptr;
        }
        return FALSE;
    }

    if (g_hInitEvent != nullptr) {
        WaitForSingleObject(g_hInitEvent, 1500);
        CloseHandle(g_hInitEvent);
        g_hInitEvent = nullptr;
    }

    if (!g_HookRunning.load(std::memory_order_acquire)) {
        if (g_WorkerThreadId != 0) {
            PostThreadMessage(g_WorkerThreadId, WM_QUIT, 0, 0);
        }
        if (g_hWorkerThread != nullptr) {
            WaitForSingleObject(g_hWorkerThread, 500);
            CloseHandle(g_hWorkerThread);
            g_hWorkerThread = nullptr;
        }
        g_WorkerThreadId = 0;
        return FALSE;
    }

    return TRUE;
}

POWERHOOK_API BOOL NativeStopSessionHook(void) {
    if (!g_HookRunning.load(std::memory_order_acquire)) {
        return TRUE;
    }

    if (g_WorkerThreadId != 0) {
        PostThreadMessage(g_WorkerThreadId, WM_QUIT, 0, 0);
    }

    if (g_hWorkerThread != nullptr) {
        WaitForSingleObject(g_hWorkerThread, 1200);
        CloseHandle(g_hWorkerThread);
        g_hWorkerThread = nullptr;
    }

    g_WorkerThreadId = 0;
    g_HookRunning.store(false, std::memory_order_release);
    return TRUE;
}

POWERHOOK_API int NativeGetLastSessionEvent(void) {
    return g_LastSessionEvent.load(std::memory_order_relaxed);
}

POWERHOOK_API int NativeGetNextSessionEvent(int* out_event_type, int* out_session_id) {
    if (out_event_type == nullptr || out_session_id == nullptr) {
        return 0;
    }

    EnsureCSInitialized();
    ScopedCsLock lock(g_csSession);

    if (g_QueueCount <= 0) {
        return 0;
    }

    const SessionEvent& ev = g_EventQueue[static_cast<std::size_t>(g_QueueHead)];
    *out_event_type = ev.event_type;
    *out_session_id = ev.session_id;

    g_QueueHead = (g_QueueHead + 1) % kSessionEventQueueSize;
    --g_QueueCount;
    return 1;
}

POWERHOOK_API BOOL NativeIsSessionLocked(void) {
    return g_IsSessionLocked.load(std::memory_order_relaxed) ? TRUE : FALSE;
}

POWERHOOK_API BOOL NativeGetBatteryStatus(int* out_ac_status, int* out_battery_flag, int* out_percent, int* out_life_time) {
    SYSTEM_POWER_STATUS sps{};
    if (!GetSystemPowerStatus(&sps)) {
        return FALSE;
    }

    if (out_ac_status != nullptr) *out_ac_status = static_cast<int>(sps.ACLineStatus);
    if (out_battery_flag != nullptr) *out_battery_flag = static_cast<int>(sps.BatteryFlag);
    if (out_percent != nullptr) *out_percent = static_cast<int>(sps.BatteryLifePercent);
    if (out_life_time != nullptr) *out_life_time = static_cast<int>(sps.BatteryLifeTime);

    return TRUE;
}

POWERHOOK_API BOOL NativeIsOnBatteryPower(void) {
    SYSTEM_POWER_STATUS sps{};
    if (GetSystemPowerStatus(&sps)) {
        return (sps.ACLineStatus == 0) ? TRUE : FALSE;
    }
    return FALSE;
}

POWERHOOK_API int NativeGetBatteryPercent(void) {
    SYSTEM_POWER_STATUS sps{};
    if (GetSystemPowerStatus(&sps)) {
        if (sps.BatteryLifePercent != 255) {
            return static_cast<int>(sps.BatteryLifePercent);
        }
    }
    return -1;
}

POWERHOOK_API BOOL NativeIsBatteryCritical(int threshold_percent) {
    SYSTEM_POWER_STATUS sps{};
    if (GetSystemPowerStatus(&sps)) {
        if (sps.ACLineStatus == 0 && sps.BatteryLifePercent != 255) {
            return (static_cast<int>(sps.BatteryLifePercent) <= threshold_percent) ? TRUE : FALSE;
        }
    }
    return FALSE;
}

POWERHOOK_API BOOL NativeLockWorkStation(void) {
    return LockWorkStation();
}

POWERHOOK_API BOOL NativeTurnOffMonitor(void) {
    DWORD_PTR dwResult = 0;
    if (SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SYSCOMMAND,
            SC_MONITORPOWER,
            static_cast<LPARAM>(2),
            SMTO_ABORTIFHUNG | SMTO_BLOCK,
            500,
            &dwResult)) {
        return TRUE;
    }
    return SendNotifyMessageW(HWND_BROADCAST, WM_SYSCOMMAND, SC_MONITORPOWER, static_cast<LPARAM>(2));
}
