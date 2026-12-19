@echo off
setlocal enabledelayedexpansion
echo ============================================================================
echo  PowerController Commercial v3.0.0 - C++20 Win32 + WebView2 Build Wrapper
echo  (Delegates to single-source builder: scripts\build_packages.py --cpp-only)
echo ============================================================================

where python >nul 2>nul
if %ERRORLEVEL% equ 0 (
    python scripts\build_packages.py --cpp-only %*
    exit /b %ERRORLEVEL%
)

where py >nul 2>nul
if %ERRORLEVEL% equ 0 (
    py scripts\build_packages.py --cpp-only %*
    exit /b %ERRORLEVEL%
)

echo [ERR] Python 3 is required to run scripts\build_packages.py --cpp-only.
exit /b 1
