/*
 * power_exec_native.cpp
 * PowerController Pure Custom Native OS Power Execution & Privilege Engine
 * (순수 창작 Win32 전원 권한 상승 및 OS 전원 실행 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - Acquires SE_SHUTDOWN_NAME privilege directly on process token via Advapi32
 *  - Executes Shutdown, Reboot, Logoff via InitiateSystemShutdownExW / ExitWindowsEx
 *  - Executes Sleep (S3) and Hibernate (S4) via official C ABI SetSuspendState (powrprof)
 *  - Uses RAII ScopedHandle / ScopedCsLock while preserving exact extern "C" DLL ABI
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <cwchar>

#define POWEREXEC_API extern "C" __declspec(dllexport)

#ifndef SHTDN_REASON_MAJOR_APPLICATION
#define SHTDN_REASON_MAJOR_APPLICATION 0x00040000
#endif
#ifndef SHTDN_REASON_MINOR_MAINTENANCE
#define SHTDN_REASON_MINOR_MAINTENANCE 0x00000001
#endif
#ifndef SHTDN_REASON_FLAG_PLANNED
#define SHTDN_REASON_FLAG_PLANNED 0x80000000
#endif
#ifndef EWX_FORCEIFHUNG
#define EWX_FORCEIFHUNG 0x00000010
#endif

namespace {

typedef BOOLEAN (WINAPI *pfnSetSuspendState)(BOOLEAN Hibernate, BOOLEAN ForceCritical, BOOLEAN DisableWakeEvent);
typedef BOOLEAN (WINAPI *pfnIsPwrSuspendAllowed)(void);
typedef BOOLEAN (WINAPI *pfnIsPwrHibernateAllowed)(void);

class ScopedHandle {
public:
    explicit ScopedHandle(HANDLE handle) noexcept : handle_(handle) {}
    ~ScopedHandle() noexcept {
        if (valid()) {
            CloseHandle(handle_);
        }
    }
    ScopedHandle(const ScopedHandle&) = delete;
    ScopedHandle& operator=(const ScopedHandle&) = delete;

    bool valid() const noexcept {
        return handle_ != nullptr && handle_ != INVALID_HANDLE_VALUE;
    }
    HANDLE get() const noexcept { return handle_; }

private:
    HANDLE handle_;
};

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

CRITICAL_SECTION g_csPowr;
BOOL g_csPowrInit = FALSE;
HMODULE g_hPowrProf = nullptr;
pfnSetSuspendState g_pfnSetSuspendState = nullptr;
pfnIsPwrSuspendAllowed g_pfnIsPwrSuspendAllowed = nullptr;
pfnIsPwrHibernateAllowed g_pfnIsPwrHibernateAllowed = nullptr;

void EnsurePowrCS() noexcept {
    if (!g_csPowrInit) {
        InitializeCriticalSection(&g_csPowr);
        g_csPowrInit = TRUE;
    }
}

bool EnsurePowrProfLoaded() noexcept {
    EnsurePowrCS();
    ScopedCsLock lock(g_csPowr);
    if (g_hPowrProf == nullptr) {
        g_hPowrProf = LoadLibraryA("powrprof.dll");
        if (g_hPowrProf != nullptr) {
            g_pfnSetSuspendState = reinterpret_cast<pfnSetSuspendState>(
                GetProcAddress(g_hPowrProf, "SetSuspendState"));
            g_pfnIsPwrSuspendAllowed = reinterpret_cast<pfnIsPwrSuspendAllowed>(
                GetProcAddress(g_hPowrProf, "IsPwrSuspendAllowed"));
            g_pfnIsPwrHibernateAllowed = reinterpret_cast<pfnIsPwrHibernateAllowed>(
                GetProcAddress(g_hPowrProf, "IsPwrHibernateAllowed"));
        }
    }
    return (g_hPowrProf != nullptr && g_pfnSetSuspendState != nullptr);
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    switch (fdwReason) {
        case DLL_PROCESS_ATTACH:
            DisableThreadLibraryCalls(hinstDLL);
            EnsurePowrCS();
            break;
        case DLL_PROCESS_DETACH:
            if (lpvReserved == nullptr) {
                if (g_hPowrProf != nullptr) {
                    FreeLibrary(g_hPowrProf);
                    g_hPowrProf = nullptr;
                }
                if (g_csPowrInit) {
                    DeleteCriticalSection(&g_csPowr);
                    g_csPowrInit = FALSE;
                }
            }
            break;
    }
    return TRUE;
}

/* --------------------------------------------------------------------------
 * Exported C ABI Functions
 * -------------------------------------------------------------------------- */

POWEREXEC_API BOOL NativeEnableShutdownPrivilege(void) {
    HANDLE rawToken = nullptr;
    if (!OpenProcessToken(GetCurrentProcess(), TOKEN_ADJUST_PRIVILEGES | TOKEN_QUERY, &rawToken)) {
        return FALSE;
    }
    ScopedHandle hToken(rawToken);

    TOKEN_PRIVILEGES tkp{};
    if (!LookupPrivilegeValueW(nullptr, SE_SHUTDOWN_NAME, &tkp.Privileges[0].Luid)) {
        return FALSE;
    }

    tkp.PrivilegeCount = 1;
    tkp.Privileges[0].Attributes = SE_PRIVILEGE_ENABLED;

    SetLastError(ERROR_SUCCESS);
    const BOOL adjOk = AdjustTokenPrivileges(hToken.get(), FALSE, &tkp, 0, nullptr, nullptr);
    const DWORD err = GetLastError();

    // AdjustTokenPrivileges can return TRUE even when err == ERROR_NOT_ALL_ASSIGNED.
    return (adjOk && err == ERROR_SUCCESS) ? TRUE : FALSE;
}

POWEREXEC_API BOOL NativeCheckPowerCapabilities(int* out_can_suspend, int* out_can_hibernate, int* out_has_shutdown_priv) {
    EnsurePowrProfLoaded();

    if (out_can_suspend != nullptr) {
        *out_can_suspend = (g_pfnIsPwrSuspendAllowed != nullptr && g_pfnIsPwrSuspendAllowed()) ? 1 : 0;
    }
    if (out_can_hibernate != nullptr) {
        *out_can_hibernate = (g_pfnIsPwrHibernateAllowed != nullptr && g_pfnIsPwrHibernateAllowed()) ? 1 : 0;
    }
    if (out_has_shutdown_priv != nullptr) {
        *out_has_shutdown_priv = NativeEnableShutdownPrivilege() ? 1 : 0;
    }
    return TRUE;
}

POWEREXEC_API BOOL NativeExecuteSystemShutdown(BOOL reboot, BOOL force, DWORD timeout_sec, const wchar_t* reason) {
    NativeEnableShutdownPrivilege();

    const wchar_t* msg = (reason != nullptr && reason[0] != L'\0')
        ? reason
        : L"PowerController Scheduled Power Execution";

    const DWORD reasonCode = SHTDN_REASON_MAJOR_APPLICATION | SHTDN_REASON_MINOR_MAINTENANCE | SHTDN_REASON_FLAG_PLANNED;

    if (InitiateSystemShutdownExW(
            nullptr,
            const_cast<LPWSTR>(msg),
            timeout_sec,
            force ? TRUE : FALSE,
            reboot ? TRUE : FALSE,
            reasonCode)) {
        return TRUE;
    }

    UINT flags = reboot ? EWX_REBOOT : (EWX_SHUTDOWN | EWX_POWEROFF);
    flags |= force ? EWX_FORCE : EWX_FORCEIFHUNG;

    return ExitWindowsEx(flags, reasonCode) ? TRUE : FALSE;
}

POWEREXEC_API BOOL NativeExecuteSuspendState(BOOL hibernate, BOOL force_critical) {
    if (!EnsurePowrProfLoaded()) {
        return FALSE;
    }

    if (hibernate) {
        if (g_pfnIsPwrHibernateAllowed != nullptr && !g_pfnIsPwrHibernateAllowed()) {
            return FALSE;
        }
    } else {
        if (g_pfnIsPwrSuspendAllowed != nullptr && !g_pfnIsPwrSuspendAllowed()) {
            return FALSE;
        }
    }

    NativeEnableShutdownPrivilege();

    return g_pfnSetSuspendState(
        hibernate ? TRUE : FALSE,
        force_critical ? TRUE : FALSE,
        FALSE  // DisableWakeEvent = FALSE so RTC wake timers remain active.
    ) ? TRUE : FALSE;
}

POWEREXEC_API BOOL NativeExecuteLogoff(BOOL force) {
    const UINT flags = EWX_LOGOFF | (force ? EWX_FORCE : EWX_FORCEIFHUNG);
    const DWORD reasonCode = SHTDN_REASON_MAJOR_APPLICATION | SHTDN_REASON_MINOR_MAINTENANCE;
    return ExitWindowsEx(flags, reasonCode) ? TRUE : FALSE;
}

POWEREXEC_API BOOL NativeAbortSystemShutdown(void) {
    NativeEnableShutdownPrivilege();
    return AbortSystemShutdownW(nullptr) ? TRUE : FALSE;
}
