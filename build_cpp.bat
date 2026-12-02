@echo off
setlocal enabledelayedexpansion
echo ============================================================================
echo  PowerController Commercial v3.0.0 - C++20 Win32 + WebView2 Build Script
echo ============================================================================

if not exist dist mkdir dist

echo [1/4] Building Web UI assets for WebView2 hybrid container...
call npm run build
if errorlevel 1 (
    echo [ERR] Web UI build failed.
    exit /b 1
)

echo [2/4] Compiling C++20 Core + Win32 WebView2 Executables via CMake...
cmake -S cpp -B build_cpp -A x64
if errorlevel 1 (
    echo [ERR] CMake configure failed. Ensure Visual Studio C++ Build Tools + CMake are installed.
    exit /b 1
)

cmake --build build_cpp --config Release
if errorlevel 1 (
    echo [ERR] C++20 Release build failed.
    exit /b 1
)

echo [3/4] Running C++20 Commercial v3.0 Unit & Socket Verification Tests...
build_cpp\Release\cpp_v3_test.exe
if errorlevel 1 (
    echo [ERR] C++20 unit tests failed.
    exit /b 1
)

echo [4/4] Staging Commercial v3.0 Binaries into dist\ ...
copy /Y build_cpp\Release\PowerController.exe dist\PowerController.exe >nul
if errorlevel 1 exit /b 1
copy /Y build_cpp\Release\PowerNetworkScheduler.exe dist\PowerNetworkScheduler.exe >nul
if errorlevel 1 exit /b 1
if exist cpp\third_party\webview2\build\native\x64\WebView2Loader.dll (
    copy /Y cpp\third_party\webview2\build\native\x64\WebView2Loader.dll dist\WebView2Loader.dll >nul
)

echo [OK] Build complete:
echo   - dist\PowerController.exe (C++20 Win32+WebView2 Commercial Client)
echo   - dist\PowerNetworkScheduler.exe (C++20 Win32+WebView2 Commercial Control Tower)
exit /b 0
