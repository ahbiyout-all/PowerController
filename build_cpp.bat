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

echo [4/4] Staging Dual Commercial v3.0 Binaries into dist\ ...
copy /Y build_cpp\Release\PowerController.exe dist\PowerController.exe >nul
if errorlevel 1 exit /b 1
copy /Y build_cpp\Release\PowerNetworkScheduler.exe dist\PowerNetworkScheduler.exe >nul
if errorlevel 1 exit /b 1
if exist cpp\third_party\webview2\build\native\x64\WebView2Loader.dll (
    copy /Y cpp\third_party\webview2\build\native\x64\WebView2Loader.dll dist\WebView2Loader.dll >nul
)

if not exist dist\PowerController\dist mkdir dist\PowerController\dist >nul 2>&1
if not exist dist\PowerNetworkScheduler\dist mkdir dist\PowerNetworkScheduler\dist >nul 2>&1
copy /Y dist\PowerController.exe dist\PowerController\PowerController.exe >nul
copy /Y dist\PowerNetworkScheduler.exe dist\PowerNetworkScheduler\PowerNetworkScheduler.exe >nul
if exist dist\WebView2Loader.dll (
    copy /Y dist\WebView2Loader.dll dist\PowerController\WebView2Loader.dll >nul
    copy /Y dist\WebView2Loader.dll dist\PowerNetworkScheduler\WebView2Loader.dll >nul
)
if exist dist\index.html (
    copy /Y dist\index.html dist\PowerController\dist\index.html >nul
    copy /Y dist\index.html dist\PowerNetworkScheduler\dist\index.html >nul
)
if exist dist\manifest.json (
    copy /Y dist\manifest.json dist\PowerController\dist\manifest.json >nul
    copy /Y dist\manifest.json dist\PowerNetworkScheduler\dist\manifest.json >nul
) else if exist public\manifest.json (
    copy /Y public\manifest.json dist\PowerController\dist\manifest.json >nul
    copy /Y public\manifest.json dist\PowerNetworkScheduler\dist\manifest.json >nul
)
if exist PowerController.png (
    copy /Y PowerController.png dist\PowerController\dist\PowerController.png >nul
    copy /Y PowerController.png dist\PowerNetworkScheduler\dist\PowerController.png >nul
)
if exist PowerController.ico (
    copy /Y PowerController.ico dist\PowerController\dist\PowerController.ico >nul
    copy /Y PowerController.ico dist\PowerNetworkScheduler\dist\PowerController.ico >nul
)
if exist dist\assets (
    xcopy /e /i /y dist\assets dist\PowerController\dist\assets\ >nul 2>&1
    xcopy /e /i /y dist\assets dist\PowerNetworkScheduler\dist\assets\ >nul 2>&1
)

echo [OK] Build complete:
echo   - dist\PowerController\PowerController.exe (C++20 Client Agent)
echo   - dist\PowerNetworkScheduler\PowerNetworkScheduler.exe (C++20 Control Tower)
exit /b 0
