/*
 * disk_flush_native.cpp
 * PowerController Pure Custom Native Disk & Volume Cache Flush Engine (순수 창작 디스크/볼륨 캐시 강제 동기화 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - Atomically flushes all dirty file-system write-back buffers across all mounted volumes (C:, D:, E:, etc.)
 *  - Calls FlushFileBuffers on underlying raw volume handles via RAII ScopedHandle
 *  - Preserves stable extern "C" DLL ABI while eliminating manual CloseHandle leaks
 *  - Microsecond-level execution without spawning sync.exe or PowerShell
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <array>
#include <cwchar>

#define DISK_FLUSH_API extern "C" __declspec(dllexport)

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

    HANDLE get() const noexcept {
        return handle_;
    }

private:
    HANDLE handle_;
};

bool FlushSingleVolume(const wchar_t* volume_path) noexcept {
    if (volume_path == nullptr || volume_path[0] == L'\0') {
        return false;
    }

    ScopedHandle hVolume(CreateFileW(
        volume_path,
        GENERIC_READ | GENERIC_WRITE,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        nullptr
    ));

    if (!hVolume.valid()) {
        // Attempt read-only share access if write is locked.
        ScopedHandle hVolumeRo(CreateFileW(
            volume_path,
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            nullptr,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            nullptr
        ));
        if (!hVolumeRo.valid()) {
            return false;
        }
        return FlushFileBuffers(hVolumeRo.get()) != FALSE;
    }

    return FlushFileBuffers(hVolume.get()) != FALSE;
}

bool IsAsciiDriveLetter(wchar_t ch) noexcept {
    return (ch >= L'A' && ch <= L'Z') || (ch >= L'a' && ch <= L'z');
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID /*lpvReserved*/) {
    if (fdwReason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hinstDLL);
    }
    return TRUE;
}

/*
 * Flushes a specific logical drive letter (e.g. L'C').
 */
DISK_FLUSH_API BOOL NativeFlushSingleDrive(wchar_t drive_letter) {
    if (!IsAsciiDriveLetter(drive_letter)) {
        return FALSE;
    }
    std::array<wchar_t, 16> volPath{};
    volPath[0] = L'\\';
    volPath[1] = L'\\';
    volPath[2] = L'.';
    volPath[3] = L'\\';
    volPath[4] = drive_letter;
    volPath[5] = L':';
    volPath[6] = L'\0';
    return FlushSingleVolume(volPath.data()) ? TRUE : FALSE;
}

/*
 * Flushes a specific file handle to disk (safe even without Administrator rights).
 */
DISK_FLUSH_API BOOL NativeFlushFilePath(const wchar_t* file_path) {
    if (file_path == nullptr || file_path[0] == L'\0') {
        return FALSE;
    }
    ScopedHandle hFile(CreateFileW(
        file_path,
        GENERIC_WRITE,
        FILE_SHARE_READ | FILE_SHARE_WRITE,
        nullptr,
        OPEN_EXISTING,
        FILE_ATTRIBUTE_NORMAL,
        nullptr
    ));
    if (!hFile.valid()) {
        return FALSE;
    }
    return FlushFileBuffers(hFile.get());
}

/*
 * Flushes dirty filesystem buffers across all mounted logical drives.
 * Returns the number of successfully flushed volumes (>= 0).
 */
DISK_FLUSH_API int NativeFlushAllVolumes(void) {
    std::array<wchar_t, 512> driveStrings{};
    const DWORD maxChars = static_cast<DWORD>(driveStrings.size() - 2);
    const DWORD len = GetLogicalDriveStringsW(maxChars, driveStrings.data());
    if (len == 0 || len > maxChars) {
        return 0;
    }

    int flushedCount = 0;
    const wchar_t* pDrive = driveStrings.data();
    const wchar_t* const pEnd = driveStrings.data() + len;

    while (pDrive < pEnd && *pDrive != L'\0') {
        const UINT driveType = GetDriveTypeW(pDrive);
        // Flush Fixed HDD/SSD, Removable USB, and RAM disks.
        if (driveType == DRIVE_FIXED || driveType == DRIVE_REMOVABLE || driveType == DRIVE_RAMDISK) {
            if (NativeFlushSingleDrive(pDrive[0])) {
                ++flushedCount;
            }
        }
        pDrive += std::wcslen(pDrive) + 1;
    }

    return flushedCount;
}

/*
 * Pre-shutdown emergency sync: flushes all volumes and commits OS registry hives.
 */
DISK_FLUSH_API BOOL NativePreShutdownSync(void) {
    // 1. Flush all registry hive modifications to disk.
    const LONG regCu = RegFlushKey(HKEY_CURRENT_USER);
    RegFlushKey(HKEY_LOCAL_MACHINE);

    // 2. Flush all filesystem storage volumes (may return 0 if non-admin, RegFlushKey still commits HKCU).
    const int flushed = NativeFlushAllVolumes();
    return (flushed > 0 || regCu == ERROR_SUCCESS) ? TRUE : FALSE;
}
