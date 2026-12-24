#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Windows Official Installer Package Builder for PowerController Commercial v3.1.0
Builds two independent C++20 Win32 + Microsoft Edge WebView2 applications:
  1. PowerController.exe         -> PowerController_Setup_vX.Y.Z.exe
  2. PowerNetworkScheduler.exe   -> PowerNetworkScheduler_Setup_vX.Y.Z.exe
"""

import os
import sys
import json
import shutil
import subprocess

# UTF-8 Encoding
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILD_DIR = os.path.join(ROOT_DIR, "build_output")
PC_DIR = os.path.join(BUILD_DIR, "pc")
SCHEDULER_DIR = os.path.join(BUILD_DIR, "scheduler")
RELEASE_ASSETS_DIR = os.path.join(ROOT_DIR, "release_assets")


def get_app_version():
    try:
        with open(os.path.join(ROOT_DIR, "package.json"), "r", encoding="utf-8") as f:
            data = json.load(f)
            return data.get("version", "3.1.0").strip()
    except Exception:
        return "3.1.0"


APP_VER = get_app_version()
ALLOW_STUBS = "--allow-stubs" in sys.argv
CPP_ONLY = "--cpp-only" in sys.argv
SKIP_DLLS = "--skip-dlls" in sys.argv


def build_web_assets():
    dist_index = os.path.join(ROOT_DIR, "dist", "index.html")
    if "--skip-web" in sys.argv and os.path.exists(dist_index):
        print("[*] 1. WebView2 frontend assets verified (--skip-web active, dist/index.html exists)...")
        return True
    print("[*] 1. Compiling WebView2 frontend UI (npm run build)...")
    npm_cmd = "npm.cmd" if sys.platform == "win32" else "npm"
    try:
        res = subprocess.run([npm_cmd, "run", "build"], cwd=ROOT_DIR, shell=(sys.platform == "win32"))
        if res.returncode != 0:
            res = subprocess.run("npm run build", cwd=ROOT_DIR, shell=True)
        return res.returncode == 0
    except Exception as e:
        print(f"[*] Subprocess fallback trying shell=True: {e}")
        res = subprocess.run("npm run build", cwd=ROOT_DIR, shell=True)
        return res.returncode == 0


def find_iscc():
    """Locate Inno Setup Compiler (ISCC.exe)"""
    candidates = [
        "iscc",
        "iscc.exe",
        r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
        r"C:\Program Files\Inno Setup 6\ISCC.exe",
        r"C:\Program Files (x86)\Inno Setup 5\ISCC.exe",
        r"C:\Program Files\Inno Setup 5\ISCC.exe",
    ]
    for c in candidates:
        if os.path.isabs(c):
            if os.path.exists(c):
                return c
        else:
            path = shutil.which(c)
            if path:
                return path
    return None


def build_cpp_binaries():
    """Compile Commercial v3.1.0 C++20 Win32 + WebView2 binaries via CMake or g++."""
    cpp_dir = os.path.join(ROOT_DIR, "cpp")
    dist_dir = os.path.join(ROOT_DIR, "dist")
    pc_stage = os.path.join(dist_dir, "PowerController")
    sched_stage = os.path.join(dist_dir, "PowerNetworkScheduler")
    os.makedirs(dist_dir, exist_ok=True)
    os.makedirs(pc_stage, exist_ok=True)
    os.makedirs(sched_stage, exist_ok=True)

    # Remove stale binaries before rebuilding so failed builds can never silently reuse old artifacts
    for stale in (
        os.path.join(dist_dir, "PowerController.exe"),
        os.path.join(dist_dir, "PowerNetworkScheduler.exe"),
        os.path.join(pc_stage, "PowerController.exe"),
        os.path.join(pc_stage, "PowerNetworkScheduler.exe"),
        os.path.join(sched_stage, "PowerNetworkScheduler.exe"),
    ):
        if os.path.exists(stale):
            os.remove(stale)

    if sys.platform != "win32":
        if not ALLOW_STUBS:
            print("[!] ERROR: Real Windows C++20 executables cannot be compiled on non-Windows hosts (pass --allow-stubs for dry-run packaging).")
            return False
        print("[*] Non-Windows host detected (--allow-stubs): generating staged stub binaries for packaging test...")
        for exe_name, stage_dir in (
            ("PowerController.exe", pc_stage),
            ("PowerNetworkScheduler.exe", sched_stage),
        ):
            out_path = os.path.join(dist_dir, exe_name)
            with open(out_path, "wb") as f:
                f.write(b"MZP(Stub Windows PE binary for Linux preview/test)\n")
            shutil.copy2(out_path, os.path.join(stage_dir, exe_name))
            print(f"[✓] Staged stub binary: {exe_name}")
        return True

    cmake_exe = shutil.which("cmake")
    cpp_build_dir = os.path.join(ROOT_DIR, "build_cpp")
    built_pc = False
    built_sched = False

    if cmake_exe and os.path.exists(os.path.join(cpp_dir, "CMakeLists.txt")):
        print("[*] (1) Configuring & building C++20 Commercial v3.0 binaries via CMake...")
        cfg_cmd = [cmake_exe, "-S", "cpp", "-B", "build_cpp"]
        if sys.platform == "win32":
            cfg_cmd += ["-A", "x64"]
        cfg_res = subprocess.run(cfg_cmd, cwd=ROOT_DIR, check=False)
        if cfg_res.returncode != 0:
            print(f"[!] CMake configure failed (exit={cfg_res.returncode})")
        else:
            bld_res = subprocess.run(
                [cmake_exe, "--build", "build_cpp", "--config", "Release"],
                cwd=ROOT_DIR,
                check=False,
            )
            if bld_res.returncode != 0:
                print(f"[!] CMake Release build failed (exit={bld_res.returncode})")
            else:
                test_candidates = [
                    os.path.join(cpp_build_dir, "Release", "cpp_v3_test.exe"),
                    os.path.join(cpp_build_dir, "cpp_v3_test.exe"),
                    os.path.join(cpp_build_dir, "cpp_v3_test"),
                ]
                for tc in test_candidates:
                    if os.path.exists(tc):
                        print(f"[*] Running C++20 verification suite: {tc}")
                        test_res = subprocess.run([tc], cwd=ROOT_DIR, check=False)
                        if test_res.returncode != 0:
                            print(f"[!] C++20 verification suite failed (exit={test_res.returncode})")
                            return False
                        break

                for exe_name, stage_dir in (
                    ("PowerController.exe", pc_stage),
                    ("PowerNetworkScheduler.exe", sched_stage),
                ):
                    for cand in (
                        os.path.join(cpp_build_dir, "Release", exe_name),
                        os.path.join(cpp_build_dir, exe_name),
                    ):
                        if os.path.exists(cand):
                            shutil.copy2(cand, os.path.join(dist_dir, exe_name))
                            shutil.copy2(cand, os.path.join(stage_dir, exe_name))
                            print(f"[✓] Staged C++20 binary: {exe_name} ({os.path.getsize(cand):,} bytes)")
                            if exe_name == "PowerController.exe":
                                built_pc = True
                            else:
                                built_sched = True
                            break

    # Fallback: direct MinGW g++ compilation on Windows if CMake is unavailable or failed
    if sys.platform == "win32" and (not built_pc or not built_sched):
        gxx = shutil.which("g++")
        if gxx:
            print("[*] Fallback compiling C++20 Commercial v3.0 binaries with MinGW g++...")
            core_srcs = [
                "cpp/src/crypto_v3.cpp",
                "cpp/src/license_engine.cpp",
                "cpp/src/net_v3_transport.cpp",
                "cpp/src/self_updater.cpp",
                "cpp/src/native_hardware_suite.cpp",
                "cpp/src/system_telemetry.cpp",
                "cpp/src/tray_formatter.cpp",
                "cpp/src/webview2_rpc_router.cpp",
                "cpp/src/win32_webview2_host.cpp",
            ]
            win_defs = ["-DUNICODE", "-D_UNICODE", "-DWIN32_LEAN_AND_MEAN", "-DNOMINMAX"]
            wv2_inc = os.path.join(cpp_dir, "third_party", "webview2", "build", "native", "include")
            inc_flags = ["-Icpp/include"]
            if os.path.exists(os.path.join(wv2_inc, "WebView2.h")):
                inc_flags.append(f"-I{wv2_inc}")
            win_libs = ["-lws2_32", "-lbcrypt", "-liphlpapi", "-luser32", "-lshell32", "-lole32", "-lwinhttp", "-ladvapi32", "-mwindows"]
            for target_exe, app_src, stage_dir in (
                ("PowerController.exe", "cpp/apps/power_controller_main.cpp", pc_stage),
                ("PowerNetworkScheduler.exe", "cpp/apps/network_scheduler_main.cpp", sched_stage),
            ):
                out_path = os.path.join(dist_dir, target_exe)
                res = subprocess.run(
                    [gxx, "-std=c++20", "-O2", "-finput-charset=UTF-8", "-static", "-static-libgcc", "-static-libstdc++", *win_defs, *inc_flags, *core_srcs, app_src, "-o", out_path, *win_libs],
                    cwd=ROOT_DIR,
                    check=False,
                )
                if res.returncode == 0 and os.path.exists(out_path):
                    shutil.copy2(out_path, os.path.join(stage_dir, target_exe))
                    print(f"[✓] MinGW g++ staged: {target_exe}")
                    if target_exe == "PowerController.exe":
                        built_pc = True
                    else:
                        built_sched = True

    # Stage WebView2 UI bundle (dist/index.html + dist/assets + icons) cleanly inside BOTH app folders
    root_index = os.path.join(dist_dir, "index.html")
    root_assets = os.path.join(dist_dir, "assets")
    for stage_dir in (pc_stage, sched_stage):
        wv_stage_dist = os.path.join(stage_dir, "dist")
        os.makedirs(wv_stage_dist, exist_ok=True)
        if os.path.exists(root_index):
            shutil.copy2(root_index, os.path.join(wv_stage_dist, "index.html"))
        if os.path.isdir(root_assets):
            shutil.copytree(root_assets, os.path.join(wv_stage_dist, "assets"), dirs_exist_ok=True)
        for icon_name in ("PowerController.png", "PowerController.ico", "manifest.json"):
            for src_cand in (
                os.path.join(dist_dir, icon_name),
                os.path.join(ROOT_DIR, "public", icon_name),
                os.path.join(ROOT_DIR, icon_name),
            ):
                if os.path.exists(src_cand):
                    shutil.copy2(src_cand, os.path.join(wv_stage_dist, icon_name))
                    break

    # Copy WebView2Loader.dll if bundled in repo root or cpp/third_party
    for wv_cand in (
        os.path.join(ROOT_DIR, "WebView2Loader.dll"),
        os.path.join(cpp_dir, "third_party", "webview2", "build", "native", "x64", "WebView2Loader.dll"),
    ):
        if os.path.exists(wv_cand):
            shutil.copy2(wv_cand, os.path.join(dist_dir, "WebView2Loader.dll"))
            shutil.copy2(wv_cand, os.path.join(pc_stage, "WebView2Loader.dll"))
            shutil.copy2(wv_cand, os.path.join(sched_stage, "WebView2Loader.dll"))
            print("[✓] Staged WebView2Loader.dll (both app folders)")
            break

    return built_pc and built_sched


def compile_native_dlls():
    """Compile 12 Pure Custom Native Hardware DLLs on Windows hosts."""
    if sys.platform != "win32":
        return

    dist_dir = os.path.join(ROOT_DIR, "dist")
    pc_stage = os.path.join(dist_dir, "PowerController")
    sched_stage = os.path.join(dist_dir, "PowerNetworkScheduler")
    os.makedirs(pc_stage, exist_ok=True)
    os.makedirs(sched_stage, exist_ok=True)

    native_specs = [
        ("native/power_core_native.cpp", "PowerCoreNative.dll", True, ["-lkernel32", "-luser32"], ["kernel32.lib", "user32.lib"]),
        ("native/net_beacon_engine.cpp", "NetBeaconEngine.dll", True, ["-lkernel32", "-luser32", "-lws2_32"], ["kernel32.lib", "user32.lib", "ws2_32.lib"]),
        ("native/firewall_native.cpp", "FirewallNative.dll", True, ["-lole32", "-loleaut32"], ["ole32.lib", "oleaut32.lib"]),
        ("native/sys_power_hook.cpp", "SysPowerHook.dll", True, ["-lkernel32", "-luser32", "-lwtsapi32"], ["kernel32.lib", "user32.lib", "wtsapi32.lib"]),
        ("native/schedule_crypto.cpp", "ScheduleCrypto.dll", True, ["-lkernel32", "-ladvapi32"], ["kernel32.lib", "advapi32.lib"]),
        ("native/disk_flush_native.cpp", "DiskFlushNative.dll", True, ["-lkernel32", "-ladvapi32"], ["kernel32.lib", "advapi32.lib"]),
        ("native/audio_dimmer_native.cpp", "AudioDimmerNative.dll", True, ["-lkernel32", "-lole32"], ["kernel32.lib", "ole32.lib"]),
        ("native/display_ddc_native.cpp", "DisplayDdcNative.dll", True, ["-lkernel32", "-luser32", "-ldxva2"], ["kernel32.lib", "user32.lib", "dxva2.lib"]),
        ("native/low_level_input_idle_native.cpp", "LowLevelInputIdleNative.dll", True, ["-lkernel32", "-luser32"], ["kernel32.lib", "user32.lib"]),
        ("native/commander_tcp_dispatcher.cpp", "CommanderTcpDispatcherNative.dll", True, ["-lkernel32", "-lws2_32"], ["kernel32.lib", "ws2_32.lib"]),
        ("native/commander_ping_scanner.cpp", "CommanderPingScannerNative.dll", True, ["-lkernel32", "-lws2_32", "-liphlpapi"], ["kernel32.lib", "ws2_32.lib", "iphlpapi.lib"]),
        ("native/power_exec_native.cpp", "PowerExecNative.dll", True, ["-lkernel32", "-luser32", "-ladvapi32", "-lpowrprof"], ["kernel32.lib", "user32.lib", "advapi32.lib", "powrprof.lib"]),
    ]

    c_comp = shutil.which("gcc") or shutil.which("clang")
    cpp_comp = shutil.which("g++") or shutil.which("clang++")
    msvc_cl = shutil.which("cl")
    vcvars64_bat = None
    if not msvc_cl and not (c_comp and cpp_comp):
        vswhere_exe = os.path.join(
            os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
            "Microsoft Visual Studio", "Installer", "vswhere.exe"
        )
        if os.path.exists(vswhere_exe):
            try:
                vs_path = subprocess.check_output(
                    [vswhere_exe, "-latest", "-products", "*", "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath"],
                    text=True, encoding="utf-8", errors="ignore"
                ).strip()
                if vs_path:
                    cand = os.path.join(vs_path, "VC", "Auxiliary", "Build", "vcvars64.bat")
                    if os.path.exists(cand):
                        vcvars64_bat = cand
            except Exception:
                vcvars64_bat = None

    native_obj_dir = os.path.join(ROOT_DIR, "build_output", "native_obj")
    os.makedirs(native_obj_dir, exist_ok=True)
    failed_dlls = []

    for rel_src, dll_name, is_cpp, gnu_libs, msvc_libs in native_specs:
        src_path = os.path.join(ROOT_DIR, rel_src)
        out_root = os.path.join(ROOT_DIR, dll_name)
        if not os.path.exists(src_path):
            continue
        stem = os.path.splitext(dll_name)[0]
        obj_path = os.path.join(native_obj_dir, f"{stem}.obj")
        imp_path = os.path.join(native_obj_dir, f"{stem}.lib")
        comp = cpp_comp if is_cpp else c_comp
        rc = 0
        if msvc_cl:
            flags = ["/nologo", "/utf-8", "/O2", "/MT", "/EHsc", "/LD"] if is_cpp else ["/nologo", "/utf-8", "/O2", "/MT", "/LD"]
            res = subprocess.run(
                [msvc_cl, *flags, src_path, f"/Fo:{obj_path}", f"/Fe:{out_root}", *msvc_libs, "/link", f"/IMPLIB:{imp_path}"],
                cwd=ROOT_DIR, check=False
            )
            rc = res.returncode
        elif comp:
            res = subprocess.run(
                [comp, "-O2", "-finput-charset=UTF-8", "-shared", "-static", "-static-libgcc", "-static-libstdc++", "-o", out_root, src_path, *gnu_libs],
                cwd=ROOT_DIR, check=False
            )
            rc = res.returncode
        elif vcvars64_bat:
            flags = ["/nologo", "/utf-8", "/O2", "/MT", "/EHsc", "/LD"] if is_cpp else ["/nologo", "/utf-8", "/O2", "/MT", "/LD"]
            cmd_line = subprocess.list2cmdline(
                ["cl", *flags, src_path, f"/Fo:{obj_path}", f"/Fe:{out_root}", *msvc_libs, "/link", f"/IMPLIB:{imp_path}"]
            )
            res = subprocess.run(
                ["cmd", "/d", "/c", f'call "{vcvars64_bat}" >nul 2>&1 && {cmd_line}'],
                cwd=ROOT_DIR, check=False
            )
            rc = res.returncode
        else:
            continue

        if rc != 0 or not os.path.exists(out_root):
            failed_dlls.append(dll_name)
            print(f"[!] Failed compiling Pure Custom Native DLL: {dll_name} (exit={rc})")
            continue

        shutil.copy2(out_root, os.path.join(dist_dir, dll_name))
        shutil.copy2(out_root, os.path.join(pc_stage, dll_name))
        shutil.copy2(out_root, os.path.join(sched_stage, dll_name))
        print(f"[✓] Compiled Pure Custom Native DLL: {dll_name}")

    shutil.rmtree(native_obj_dir, ignore_errors=True)
    if failed_dlls:
        print(f"[!] Native DLL build completed with failures: {', '.join(failed_dlls)}")

    for helper in ["Register_Firewall_Rules.bat", "PowerController.ico", "PowerController.png"]:
        hp = os.path.join(ROOT_DIR, helper)
        if os.path.exists(hp):
            shutil.copy2(hp, os.path.join(pc_stage, helper))
            if helper != "Register_Firewall_Rules.bat":
                shutil.copy2(hp, os.path.join(sched_stage, helper))


def compile_inno_setup(iscc_path, iss_filename, setup_prefix, output_dir):
    setup_name = f"{setup_prefix}v{APP_VER}.exe"
    setup_exe = os.path.join(ROOT_DIR, "dist", setup_name)
    if not iscc_path or sys.platform != "win32":
        if not ALLOW_STUBS:
            print(f"[!] ERROR: Inno Setup 6 Compiler (ISCC.exe) is required on Windows to build {setup_name} (pass --allow-stubs for dry-run placeholder).")
            return False
        print(f"[*] Non-Windows or Inno Setup missing (--allow-stubs): generating placeholder installer {setup_name}...")
        os.makedirs(os.path.join(ROOT_DIR, "dist"), exist_ok=True)
        with open(setup_exe, "wb") as f:
            f.write(b"MZP(Stub Windows Inno Setup binary for Linux preview/test)\n")
    else:
        iss_file = os.path.join(ROOT_DIR, iss_filename)
        if not os.path.exists(iss_file):
            print(f"[!] ERROR: Inno Setup script not found: {iss_file}")
            return False
        print(f"[*] Running Inno Setup 6 compiler on {iss_filename}...")
        iscc_res = subprocess.run([iscc_path, f"/DMyAppVersion={APP_VER}", iss_file], cwd=ROOT_DIR, check=False)
        if iscc_res.returncode != 0:
            print(f"[!] ERROR: ISCC.exe failed for {iss_filename} (exit={iscc_res.returncode})")
            return False

    if not os.path.exists(setup_exe) or os.path.getsize(setup_exe) == 0:
        print(f"[!] ERROR: Expected setup installer not generated: {setup_exe}")
        return False

    os.makedirs(output_dir, exist_ok=True)
    os.makedirs(RELEASE_ASSETS_DIR, exist_ok=True)
    target_installer = os.path.join(output_dir, setup_name)
    release_installer = os.path.join(RELEASE_ASSETS_DIR, setup_name)
    shutil.copy2(setup_exe, target_installer)
    shutil.copy2(setup_exe, release_installer)
    print(f"[✓] Official Windows Installer ready: {setup_name} ({os.path.getsize(target_installer):,} bytes)")
    return True


def build_dual_installers():
    """Build TWO independent Windows Inno Setup 6 Installers for Commercial C++20 v3.1.0."""
    print(
        f"\n[*] 2. Building Dual Windows Official Installers:\n"
        f"    (a) PowerController_Setup_v{APP_VER}.exe\n"
        f"    (b) PowerNetworkScheduler_Setup_v{APP_VER}.exe"
    )
    os.makedirs(PC_DIR, exist_ok=True)
    os.makedirs(SCHEDULER_DIR, exist_ok=True)
    os.makedirs(RELEASE_ASSETS_DIR, exist_ok=True)
    dist_dir = os.path.join(ROOT_DIR, "dist")
    os.makedirs(dist_dir, exist_ok=True)

    # 1) Compile primary C++20 Win32 + WebView2 binaries & WebView2 UI assets
    if not build_cpp_binaries():
        print("[!] ERROR: Failed to build PowerController.exe and/or PowerNetworkScheduler.exe!")
        return False

    required_stage_files = [
        os.path.join(dist_dir, "PowerController.exe"),
        os.path.join(dist_dir, "PowerNetworkScheduler.exe"),
        os.path.join(dist_dir, "index.html"),
    ]
    for req in required_stage_files:
        if not os.path.exists(req) or os.path.getsize(req) == 0:
            print(f"[!] ERROR: Required staged artifact missing or empty: {req}")
            return False

    # 2) Compile 12 Pure Custom Native DLLs
    if not SKIP_DLLS:
        compile_native_dlls()

    # 3) Inno Setup ISCC compilation for BOTH installers (require ISCC unless --allow-stubs)
    iscc_path = find_iscc()
    if not iscc_path and ALLOW_STUBS:
        print("[*] Inno Setup 6 Compiler (ISCC.exe) not found (--allow-stubs): generating stub installers for verification test...")

    ok_pc = compile_inno_setup(iscc_path, "PowerController.iss", "PowerController_Setup_", PC_DIR)
    ok_sched = compile_inno_setup(iscc_path, "PowerNetworkScheduler.iss", "PowerNetworkScheduler_Setup_", SCHEDULER_DIR)
    return ok_pc and ok_sched


def main():
    print("=" * 72)
    print(f"  PowerController Dual Commercial C++20 Installer Builder [v{APP_VER}]")
    print("  Architecture : C++20 Win32 + Edge WebView2 + Protocol v3.0")
    print(f"  Target #1    : PowerController_Setup_v{APP_VER}.exe (Client Agent)")
    print(f"  Target #2    : PowerNetworkScheduler_Setup_v{APP_VER}.exe (Control Tower)")
    print("=" * 72)

    if not build_web_assets():
        print("[!] ERROR: WebView2 frontend UI build failed.")
        sys.exit(1)

    if CPP_ONLY:
        if not build_cpp_binaries():
            print("[!] ERROR: Failed to build PowerController.exe and/or PowerNetworkScheduler.exe!")
            sys.exit(1)
        if not SKIP_DLLS:
            compile_native_dlls()
        print("\n[OK] C++20 binary staging complete (--cpp-only):")
        print("  - dist/PowerController/PowerController.exe")
        print("  - dist/PowerNetworkScheduler/PowerNetworkScheduler.exe")
        return

    if not build_dual_installers():
        print("[!] ERROR: Windows Commercial Dual Setup packaging failed.")
        sys.exit(1)

    print("\n" + "=" * 68)
    print("  Windows Commercial Setup Packaging Pipeline Complete")
    print(f"  Destination Folder : {RELEASE_ASSETS_DIR}")
    if os.path.exists(RELEASE_ASSETS_DIR):
        for f in os.listdir(RELEASE_ASSETS_DIR):
            fp = os.path.join(RELEASE_ASSETS_DIR, f)
            print(f"    - {f} ({os.path.getsize(fp):,} bytes)")
    print("=" * 68)


if __name__ == "__main__":
    main()
