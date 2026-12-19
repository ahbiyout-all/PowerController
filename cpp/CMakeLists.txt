cmake_minimum_required(VERSION 3.20)
project(PowerControllerV3Commercial LANGUAGES C CXX)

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
    src/native_hardware_suite.cpp
    src/system_telemetry.cpp
    src/tray_formatter.cpp
    src/webview2_rpc_router.cpp
    src/win32_webview2_host.cpp
)

target_include_directories(pc_v3_core PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if (WIN32)
    target_compile_definitions(pc_v3_core PUBLIC UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
    target_compile_options(pc_v3_core PUBLIC
        $<$<CXX_COMPILER_ID:MSVC>:/utf-8>
        $<$<C_COMPILER_ID:MSVC>:/utf-8>
        $<$<CXX_COMPILER_ID:GNU>:-finput-charset=UTF-8>
        $<$<C_COMPILER_ID:GNU>:-finput-charset=UTF-8>
    )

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

# Optional unified build for the 12 Pure Custom Native Hardware DLLs (Windows only)
option(BUILD_NATIVE_DLLS "Build the 12 custom Windows native hardware DLLs alongside the C++20 host" OFF)
if (WIN32 AND BUILD_NATIVE_DLLS)
    set(NATIVE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../native")
    function(add_pc_native_dll target_name src_file)
        add_library(${target_name} SHARED "${NATIVE_DIR}/${src_file}")
        set_target_properties(${target_name} PROPERTIES PREFIX "" OUTPUT_NAME "${target_name}")
        target_compile_options(${target_name} PRIVATE
            $<$<CXX_COMPILER_ID:MSVC>:/utf-8>
            $<$<C_COMPILER_ID:MSVC>:/utf-8>
            $<$<CXX_COMPILER_ID:GNU>:-finput-charset=UTF-8>
            $<$<C_COMPILER_ID:GNU>:-finput-charset=UTF-8>
        )
        target_link_libraries(${target_name} PRIVATE ${ARGN})
    endfunction()

    add_pc_native_dll(PowerCoreNative power_core_native.cpp kernel32 user32)
    add_pc_native_dll(NetBeaconEngine net_beacon_engine.cpp kernel32 user32 ws2_32)
    add_pc_native_dll(FirewallNative firewall_native.cpp ole32 oleaut32)
    add_pc_native_dll(SysPowerHook sys_power_hook.cpp kernel32 user32 wtsapi32)
    add_pc_native_dll(ScheduleCrypto schedule_crypto.cpp kernel32 advapi32)
    add_pc_native_dll(DiskFlushNative disk_flush_native.cpp kernel32 advapi32)
    add_pc_native_dll(AudioDimmerNative audio_dimmer_native.cpp kernel32 ole32)
    add_pc_native_dll(DisplayDdcNative display_ddc_native.cpp kernel32 user32 dxva2)
    add_pc_native_dll(LowLevelInputIdleNative low_level_input_idle_native.cpp kernel32 user32)
    add_pc_native_dll(CommanderTcpDispatcherNative commander_tcp_dispatcher.cpp kernel32 ws2_32)
    add_pc_native_dll(CommanderPingScannerNative commander_ping_scanner.cpp kernel32 ws2_32 iphlpapi)
    add_pc_native_dll(PowerExecNative power_exec_native.cpp kernel32 user32 advapi32 powrprof)
endif()

