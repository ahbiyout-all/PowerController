/*
 * low_level_input_idle_native.cpp
 * PowerController Pure Custom Native Low-Level Input & Idle Time Telemetry (순수 창작 무동작/유휴 시간 정밀 감시기)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - Queries GetLastInputInfo Win32 API to determine exact user inactivity milliseconds
 *  - Preserves stable extern "C" DLL ABI while validating numeric boundaries in C++
 *  - Enables ultra-precise auto-shutdown or sleep when system is idle for N minutes
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <cmath>
#include <cstdint>

#define IDLE_API extern "C" __declspec(dllexport)

namespace {

inline DWORD ComputeElapsedRolloverSafe(DWORD current_tick, DWORD last_input_tick) noexcept {
    // Unsigned 32-bit subtraction naturally handles the 49.7-day rollover without off-by-one error.
    return static_cast<DWORD>(
        static_cast<std::uint32_t>(current_tick) - static_cast<std::uint32_t>(last_input_tick)
    );
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID /*lpvReserved*/) {
    if (fdwReason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hinstDLL);
    }
    return TRUE;
}

/*
 * Returns exact milliseconds elapsed since last user keyboard or mouse input.
 */
IDLE_API DWORD NativeGetSystemIdleMilliseconds(void) {
    LASTINPUTINFO lii{};
    lii.cbSize = sizeof(LASTINPUTINFO);
    lii.dwTime = 0;

    if (!GetLastInputInfo(&lii)) {
        return 0;
    }

    return ComputeElapsedRolloverSafe(GetTickCount(), lii.dwTime);
}

/*
 * Returns idle time in seconds.
 */
IDLE_API double NativeGetSystemIdleSeconds(void) {
    const DWORD ms = NativeGetSystemIdleMilliseconds();
    return static_cast<double>(ms) / 1000.0;
}

/*
 * Checks whether user has been inactive for at least target_seconds.
 */
IDLE_API BOOL NativeIsSystemIdleFor(double target_seconds) {
    if (!std::isfinite(target_seconds) || target_seconds <= 0.0) {
        return FALSE;
    }
    return (NativeGetSystemIdleSeconds() >= target_seconds) ? TRUE : FALSE;
}
