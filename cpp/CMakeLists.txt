cmake_minimum_required(VERSION 3.20)
project(PowerControllerV3Commercial LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if (MSVC)
    set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
    foreach(flag_var
        CMAKE_C_FLAGS CMAKE_C_FLAGS_DEBUG CMAKE_C_FLAGS_RELEASE
        CMAKE_C_FLAGS_MINSIZEREL CMAKE_C_FLAGS_RELWITHDEBINFO
        CMAKE_CXX_FLAGS CMAKE_CXX_FLAGS_DEBUG CMAKE_CXX_FLAGS_RELEASE
        CMAKE_CXX_FLAGS_MINSIZEREL CMAKE_CXX_FLAGS_RELWITHDEBINFO)
        if(${flag_var} MATCHES "/MD")
            string(REGEX REPLACE "/MD" "/MT" ${flag_var} "${${flag_var}}")
        endif()
    endforeach()
endif()

add_library(pc_v3_core STATIC
    src/crypto_v3.cpp
    src/license_engine.cpp
    src/net_v3_transport.cpp
    src/self_updater.cpp
    src/win32_webview2_host.cpp
)

target_include_directories(pc_v3_core PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if (WIN32)
    target_compile_definitions(pc_v3_core PUBLIC UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)

    # Optional Microsoft.Web.WebView2 NuGet/SDK headers (resolved via WEBVIEW2_SDK_DIR or cpp/third_party/webview2)
    set(WEBVIEW2_CANDIDATE_DIRS
        "$ENV{WEBVIEW2_SDK_DIR}/build/native/include"
        "$ENV{WEBVIEW2_SDK_DIR}/include"
        "${CMAKE_CURRENT_SOURCE_DIR}/third_party/webview2/build/native/include"
        "${CMAKE_CURRENT_SOURCE_DIR}/third_party/webview2/include"
    )
    foreach(wv_dir IN LISTS WEBVIEW2_CANDIDATE_DIRS)
        if (EXISTS "${wv_dir}/WebView2.h")
            message(STATUS "[PowerController v3.0] Found WebView2 SDK header at ${wv_dir}")
            target_include_directories(pc_v3_core PRIVATE "${wv_dir}")
            break()
        endif()
    endforeach()

    target_link_libraries(pc_v3_core PUBLIC
        ws2_32
        bcrypt
        iphlpapi
        user32
        shell32
        ole32
        winhttp
        advapi32
    )
else()
    find_package(Threads REQUIRED)
    target_link_libraries(pc_v3_core PUBLIC Threads::Threads)
endif()

add_executable(PowerController WIN32 apps/power_controller_main.cpp)
target_link_libraries(PowerController PRIVATE pc_v3_core)

add_executable(PowerNetworkScheduler WIN32 apps/network_scheduler_main.cpp)
target_link_libraries(PowerNetworkScheduler PRIVATE pc_v3_core)

# Note: WIN32 flag on Windows uses WinMain unless mainCRTStartup is set; preserve standard main() entry point for portable CLI + GUI flags (--headless / --tray / --startup)
if (MSVC)
    target_link_options(PowerController PRIVATE "/SUBSYSTEM:WINDOWS" "/ENTRY:mainCRTStartup")
    target_link_options(PowerNetworkScheduler PRIVATE "/SUBSYSTEM:WINDOWS" "/ENTRY:mainCRTStartup")
elseif (MINGW)
    target_link_options(PowerController PRIVATE -mwindows)
    target_link_options(PowerNetworkScheduler PRIVATE -mwindows)
endif()

enable_testing()
add_executable(cpp_v3_test tests/cpp_v3_test.cpp)
target_link_libraries(cpp_v3_test PRIVATE pc_v3_core)
add_test(NAME cpp_v3_test COMMAND cpp_v3_test)
