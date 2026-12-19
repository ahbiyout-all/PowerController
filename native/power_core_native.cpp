/*
 * power_core_native.cpp
 * PowerController Pure Custom Native Engine (순수 창작 네이티브 코어 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - High-precision Hardware RTC Wake-up Timer (SetWaitableTimer with fResume=TRUE)
 *  - Native Thread Execution State Management (Sleep & Display prevention)
 *  - 100% Silent Process Tree Killer (Toolhelp32 + TerminateProcess without spawning taskkill)
 *  - Uses RAII ScopedHandle, ScopedCsLock, and std::vector while preserving exact extern "C" ABI
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <tlhelp32.h>
#include <cmath>
#include <cstddef>
#include <cwchar>
#include <vector>

#define POWER_CORE_API extern "C" __declspec(dllexport)

namespace {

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

struct ProcNode {
    DWORD pid;
    DWORD parentPid;
    bool visited;
};

HANDLE g_hWakeTimer = nullptr;
CRITICAL_SECTION g_csTimer;
BOOL g_csInitialized = FALSE;

void EnsureCriticalSectionInitialized() noexcept {
    if (!g_csInitialized) {
        InitializeCriticalSection(&g_csTimer);
        g_csInitialized = TRUE;
    }
}

bool TerminateSingleProcessSilent(DWORD pid) noexcept {
    if (pid == 0 || pid == 4) {
        return false;  // Protect Idle and System PID.
    }
    ScopedHandle hProc(OpenProcess(PROCESS_TERMINATE, FALSE, pid));
    if (!hProc.valid()) {
        return false;
    }
    return TerminateProcess(hProc.get(), 1) != FALSE;
}

void CollectSubtree(
    DWORD currentPid,
    std::vector<ProcNode>& allNodes,
    std::vector<DWORD>& outPids,
    std::size_t maxPids,
    int depth
) {
    if (depth > 64) {
        return;  // Guard against extreme or malformed process recursion depth.
    }
    for (ProcNode& node : allNodes) {
        if (!node.visited && node.parentPid == currentPid && node.pid != currentPid) {
            node.visited = true;
            if (outPids.size() < maxPids) {
                outPids.push_back(node.pid);
                CollectSubtree(node.pid, allNodes, outPids, maxPids, depth + 1);
            }
        }
    }
}

void CollectChildPids(DWORD parentPid, std::vector<DWORD>& outPids, std::size_t maxPids) {
    ScopedHandle hSnap(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!hSnap.valid()) {
        return;
    }

    PROCESSENTRY32W pe{};
    pe.dwSize = sizeof(PROCESSENTRY32W);

    std::vector<ProcNode> allNodes;
    allNodes.reserve(1024);

    if (Process32FirstW(hSnap.get(), &pe)) {
        do {
            if (allNodes.size() >= 16384) {
                break;
            }
            allNodes.push_back(ProcNode{
                pe.th32ProcessID,
                pe.th32ParentProcessID,
                pe.th32ProcessID == parentPid,
            });
        } while (Process32NextW(hSnap.get(), &pe));
    }

    CollectSubtree(parentPid, allNodes, outPids, maxPids, 0);
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    switch (fdwReason) {
        case DLL_PROCESS_ATTACH:
            DisableThreadLibraryCalls(hinstDLL);
            EnsureCriticalSectionInitialized();
            break;
        case DLL_PROCESS_DETACH:
            if (lpvReserved == nullptr && g_csInitialized) {
                {
                    ScopedCsLock lock(g_csTimer);
                    if (g_hWakeTimer != nullptr) {
                        CancelWaitableTimer(g_hWakeTimer);
                        CloseHandle(g_hWakeTimer);
                        g_hWakeTimer = nullptr;
                    }
                }
                DeleteCriticalSection(&g_csTimer);
                g_csInitialized = FALSE;
            }
            break;
    }
    return TRUE;
}

/* --------------------------------------------------------------------------
 * 1. Hardware Wake-up Timer (하드웨어 웨이크업 타이머)
 * -------------------------------------------------------------------------- */

POWER_CORE_API BOOL NativeIsHardwareWakeSupported(void) {
    ScopedHandle hTimer(CreateWaitableTimerW(nullptr, TRUE, nullptr));
    return hTimer.valid() ? TRUE : FALSE;
}

POWER_CORE_API BOOL NativeSetHardwareWakeTimer(double seconds) {
    if (!std::isfinite(seconds) || seconds <= 0.0) {
        return FALSE;
    }

    EnsureCriticalSectionInitialized();
    ScopedCsLock lock(g_csTimer);

    if (g_hWakeTimer != nullptr) {
        CancelWaitableTimer(g_hWakeTimer);
        CloseHandle(g_hWakeTimer);
        g_hWakeTimer = nullptr;
    }

    g_hWakeTimer = CreateWaitableTimerW(nullptr, TRUE, L"PowerController_HardwareWakeTimer");
    if (g_hWakeTimer == nullptr) {
        g_hWakeTimer = CreateWaitableTimerW(nullptr, TRUE, nullptr);
    }

    if (g_hWakeTimer == nullptr) {
        return FALSE;
    }

    // Clamp to 10 years max to prevent 64-bit overflow (1 second = 10,000,000 * 100ns units).
    if (seconds > 315360000.0) {
        seconds = 315360000.0;
    }
    LARGE_INTEGER dueTime{};
    LONGLONG units = static_cast<LONGLONG>(seconds * 10000000.0);
    if (units < 1) {
        units = 1;
    }
    dueTime.QuadPart = -units;

    const BOOL success = SetWaitableTimer(
        g_hWakeTimer,
        &dueTime,
        0,
        nullptr,
        nullptr,
        TRUE  // fResume = TRUE: Wake system via hardware RTC interrupt.
    );

    if (!success) {
        CloseHandle(g_hWakeTimer);
        g_hWakeTimer = nullptr;
        return FALSE;
    }

    return TRUE;
}

POWER_CORE_API BOOL NativeCancelHardwareWakeTimer(void) {
    EnsureCriticalSectionInitialized();
    ScopedCsLock lock(g_csTimer);

    if (g_hWakeTimer != nullptr) {
        CancelWaitableTimer(g_hWakeTimer);
        CloseHandle(g_hWakeTimer);
        g_hWakeTimer = nullptr;
        return TRUE;
    }
    return FALSE;
}

/* --------------------------------------------------------------------------
 * 2. Power & Execution State Management (절전 및 디스플레이 꺼짐 방지)
 * -------------------------------------------------------------------------- */

POWER_CORE_API BOOL NativeSetSleepPrevention(int prevent_sleep, int keep_display) {
    EXECUTION_STATE esFlags = ES_CONTINUOUS;

    if (prevent_sleep) {
        esFlags |= ES_SYSTEM_REQUIRED | ES_AWAYMODE_REQUIRED;
    }
    if (keep_display) {
        esFlags |= ES_DISPLAY_REQUIRED;
    }

    const EXECUTION_STATE previous = SetThreadExecutionState(esFlags);
    return (previous != 0) ? TRUE : FALSE;
}

/* --------------------------------------------------------------------------
 * 3. 100% Silent Native Process Tree Killer (무음 다계층 프로세스 킬러)
 * -------------------------------------------------------------------------- */

POWER_CORE_API int NativeKillProcessTree(unsigned long root_pid) {
    if (root_pid <= 4) {
        return 0;
    }

    std::vector<DWORD> childPids;
    childPids.reserve(128);

    try {
        CollectChildPids(static_cast<DWORD>(root_pid), childPids, 1024);
    } catch (...) {
        childPids.clear();
    }

    int killed = 0;
    // Kill children first (bottom-up).
    for (std::size_t i = childPids.size(); i > 0; --i) {
        if (TerminateSingleProcessSilent(childPids[i - 1])) {
            ++killed;
        }
    }

    if (TerminateSingleProcessSilent(static_cast<DWORD>(root_pid))) {
        ++killed;
    }

    return killed;
}

POWER_CORE_API int NativeKillProcessByName(const wchar_t* process_name) {
    if (process_name == nullptr || process_name[0] == L'\0') {
        return 0;
    }

    std::vector<DWORD> targetPids;
    {
        ScopedHandle hSnap(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
        if (!hSnap.valid()) {
            return 0;
        }

        PROCESSENTRY32W pe{};
        pe.dwSize = sizeof(PROCESSENTRY32W);
        const DWORD selfPid = GetCurrentProcessId();

        try {
            if (Process32FirstW(hSnap.get(), &pe)) {
                do {
                    if (_wcsicmp(pe.szExeFile, process_name) == 0) {
                        if (pe.th32ProcessID > 4 && pe.th32ProcessID != selfPid && targetPids.size() < 256) {
                            targetPids.push_back(pe.th32ProcessID);
                        }
                    }
                } while (Process32NextW(hSnap.get(), &pe));
            }
        } catch (...) {
            return 0;
        }
    }

    int killed = 0;
    for (DWORD pid : targetPids) {
        killed += NativeKillProcessTree(pid);
    }

    return killed;
}
