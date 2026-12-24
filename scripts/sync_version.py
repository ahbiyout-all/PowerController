#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Single Source of Truth (SSOT) Dynamic Version Synchronizer
Propagates version from package.json to all codebase, installer, C++, Python, and doc files:
  - src/types.ts (APP_VERSION)
  - main.py / network_scheduler.py / installer.py (APP_VERSION)
  - index.html & public/manifest.json
  - PowerController.iss & PowerNetworkScheduler.iss (#define MyAppVersion)
  - cpp/include/pc_v3/win32_webview2_host.hpp, cpp/include/pc_v3/self_updater.hpp, cpp/src/self_updater.cpp
  - cpp/apps/power_controller_main.cpp, cpp/apps/network_scheduler_main.cpp
  - Register_Firewall_Rules.bat, build.bat, build_cpp.bat, scripts/build_packages.py, scripts/clean_github_release_assets.py
  - scripts/build_all_platforms.bat, push_to_github.sh, push_to_github.ps1, github_sync.py
  - .github/workflows/release.yml
  - docs/PATCHNOTES.md & docs/patch_notes.md
  - version_*.txt (Windows version info stamps)
"""

import json
import os
import re

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def update_file(rel_path: str, transform) -> None:
    full_path = os.path.join(ROOT_DIR, rel_path)
    if not os.path.exists(full_path):
        return
    with open(full_path, "r", encoding="utf-8") as f:
        before = f.read()
    after = transform(before)
    if after != before:
        with open(full_path, "w", encoding="utf-8") as f:
            f.write(after)
        print(f"[OK] Synced {rel_path}")
    else:
        print(f"[=] Already in sync: {rel_path}")


def sync_versions():
    pkg_path = os.path.join(ROOT_DIR, "package.json")
    with open(pkg_path, "r", encoding="utf-8") as f:
        pkg_data = json.load(f)
    version = pkg_data.get("version", "3.1.0").strip()
    major_minor = ".".join(version.split(".")[:2])
    print(f"[*] Base Version (package.json SSOT): v{version}")

    # 1. TypeScript SSOT
    update_file(
        "src/types.ts",
        lambda s: re.sub(
            r'export const APP_VERSION\s*=\s*["\'][^"\']+["\'];',
            f"export const APP_VERSION = '{version}';",
            s,
        ),
    )

    # 2. Python entrypoints
    for py_file in ("main.py", "network_scheduler.py", "installer.py"):
        update_file(
            py_file,
            lambda s: re.sub(
                r'APP_VERSION\s*=\s*["\'][^"\']+["\']',
                f'APP_VERSION = "{version}"',
                s,
            ),
        )

    # 3. Inno Setup 6 dual installers
    for iss_file in ("PowerController.iss", "PowerNetworkScheduler.iss"):
        update_file(
            iss_file,
            lambda s: re.sub(
                r'#define MyAppVersion\s+["\'][^"\']+["\']',
                f'#define MyAppVersion "{version}"',
                s,
            ),
        )

    # 4. C++20 headers & apps
    update_file(
        "cpp/include/pc_v3/win32_webview2_host.hpp",
        lambda s: re.sub(
            r'((?:const\s+)?std::string&?\s+app_version\s*=\s*")[^"]+(")',
            rf'\g<1>{version}\g<2>',
            s,
        ),
    )
    for cpp_main in ("cpp/apps/power_controller_main.cpp", "cpp/apps/network_scheduler_main.cpp"):
        update_file(
            cpp_main,
            lambda s: re.sub(
                r'("PowerController(?:NetworkScheduler)?",\s*")\d+\.\d+\.\d+(")',
                rf'\g<1>{version}\g<2>',
                re.sub(
                    r'(req\.(?:current_version|app_version)\s*=\s*")\d+\.\d+\.\d+(")',
                    rf'\g<1>{version}\g<2>',
                    re.sub(
                        r'(host_cfg\.app_version\s*=\s*")\d+\.\d+\.\d+(")',
                        rf'\g<1>{version}\g<2>',
                        re.sub(
                            r'(SelfUpdater::checkLatestRelease\(\s*"[^"]+",\s*"[^"]+",\s*")\d+\.\d+\.\d+(")',
                            rf'\g<1>{version}\g<2>',
                            re.sub(
                                r'Up to date \(v\d+\.\d+\.\d+\)',
                                f'Up to date (v{version})',
                                s,
                            ),
                        ),
                    ),
                ),
            ),
        )
    update_file(
        "cpp/include/pc_v3/self_updater.hpp",
        lambda s: re.sub(
            r'((?:current_version|fallback_tag)\s*=\s*")\d+\.\d+\.\d+(")',
            rf'\g<1>{version}\g<2>',
            s,
        ),
    )
    update_file(
        "cpp/src/self_updater.cpp",
        lambda s: re.sub(
            r'(clean_tag\s*=\s*"v)\d+\.\d+\.\d+(")',
            rf'\g<1>{version}\g<2>',
            s,
        ),
    )

    # 5. HTML & PWA Manifest
    update_file(
        "index.html",
        lambda s: re.sub(
            r'(<meta\s+property="og:title"\s+content=")PowerController[^"]*(")',
            rf'\g<1>PowerController v{version}\g<2>',
            re.sub(r'<title>PowerController[^<]*</title>', f'<title>PowerController v{version}</title>', s),
        ),
    )
    update_file(
        "public/manifest.json",
        lambda s: re.sub(
            r'("name"\s*:\s*")PowerController v[^"]+(")',
            rf'\g<1>PowerController v{major_minor}\g<2>',
            s,
        ),
    )

    # 6. Build, Release & Firewall Scripts
    update_file(
        "Register_Firewall_Rules.bat",
        lambda s: re.sub(r'set "APP_VER=v[^"]+"', f'set "APP_VER=v{version}"', s),
    )
    update_file(
        "scripts/build_all_platforms.bat",
        lambda s: re.sub(r'set "APP_VER=[^"]+"', f'set "APP_VER={version}"', s, count=1),
    )
    update_file(
        "native/firewall_native.cpp",
        lambda s: re.sub(r'wcscpy\(ver, L"[^"]+"\);', f'wcscpy(ver, L"{version}");', s),
    )
    update_file(
        "native_bridge.py",
        lambda s: re.sub(r'(version_str:\s*str\s*=\s*")[^"]+(")', rf'\g<1>{version}\g<2>', s),
    )
    update_file(
        "push_to_github.sh",
        lambda s: re.sub(
            r'\|\| echo "[^"]+"',
            f'|| echo "{version}"',
            re.sub(r'^APP_VER="[^"]+"', f'APP_VER="{version}"', s, flags=re.MULTILINE),
        ),
    )
    update_file(
        "push_to_github.ps1",
        lambda s: re.sub(
            r'\$appVersion\s*=\s*"[^"]+"',
            f'$appVersion = "{version}"',
            s,
            count=1,
        ),
    )
    update_file(
        "github_sync.py",
        lambda s: re.sub(r'return "\d+\.\d+\.\d+"', f'return "{version}"', s),
    )
    update_file(
        "build.bat",
        lambda s: re.sub(
            r'(set "APP_VERSION=)\d+\.\d+\.\d+(")',
            rf'\g<1>{version}\g<2>',
            re.sub(
                r"(v=')[0-9]+\.[0-9]+\.[0-9]+(')",
                rf'\g<1>{version}\g<2>',
                re.sub(
                    r"(\.get\('version',\s*')[0-9]+\.[0-9]+\.[0-9]+(')",
                    rf'\g<1>{version}\g<2>',
                    s,
                ),
            ),
        ),
    )
    update_file(
        "build_cpp.bat",
        lambda s: re.sub(
            r'(PowerController Commercial v)\d+\.\d+\.\d+',
            rf'\g<1>{version}',
            s,
        ),
    )
    update_file(
        "scripts/build_packages.py",
        lambda s: re.sub(
            r'(Commercial(?:\s+C\+\+20)?\s+v)\d+\.\d+\.\d+',
            rf'\g<1>{version}',
            re.sub(
                r'(\.get\("version",\s*")\d+\.\d+\.\d+(")',
                rf'\g<1>{version}\g<2>',
                re.sub(
                    r'(return\s+")\d+\.\d+\.\d+(")',
                    rf'\g<1>{version}\g<2>',
                    s,
                ),
            ),
        ),
    )
    update_file(
        "scripts/clean_github_release_assets.py",
        lambda s: re.sub(
            r'(\.get\("version",\s*")\d+\.\d+\.\d+(")',
            rf'\g<1>{version}\g<2>',
            re.sub(
                r'(return\s+")\d+\.\d+\.\d+(")',
                rf'\g<1>{version}\g<2>',
                s,
            ),
        ),
    )
    update_file(
        ".github/workflows/release.yml",
        lambda s: re.sub(
            r"('v)\d+\.\d+\.\d+(')",
            rf'\g<1>{version}\g<2>',
            re.sub(
                r"(\(e\.g\. v)\d+\.\d+\.\d+(\))",
                rf'\g<1>{version}\g<2>',
                re.sub(r"default:\s*'v\d+\.\d+\.\d+'", f"default: 'v{version}'", s),
            ),
        ),
    )

    # 7. Docs changelog headers & README.md
    for doc in ("docs/PATCHNOTES.md", "docs/patch_notes.md"):
        update_file(
            doc,
            lambda s: re.sub(r'## \[v[0-9]+(?:\.[0-9]+)*[^\]]*\]', f'## [v{version}]', s, count=1),
        )
    update_file(
        "README.md",
        lambda s: re.sub(
            r'PowerController_Setup_v\d+\.\d+\.\d+\.exe',
            f'PowerController_Setup_v{version}.exe',
            re.sub(
                r'PowerNetworkScheduler_Setup_v\d+\.\d+\.\d+\.exe',
                f'PowerNetworkScheduler_Setup_v{version}.exe',
                re.sub(
                    r'^# PowerController v\d+\.\d+\.\d+',
                    f'# PowerController v{version}',
                    s,
                    count=1,
                    flags=re.MULTILINE,
                ),
            ),
        ),
    )

    # 8. Windows PE resource version_*.txt files
    v_parts = version.split(".")
    while len(v_parts) < 4:
        v_parts.append("0")
    v_tuple = f"({', '.join(v_parts)})"
    for v_file in ("version_main.txt", "version_network.txt", "version_setup.txt", "version_share.txt"):
        update_file(
            v_file,
            lambda s: re.sub(
                r"StringStruct\('FileVersion',\s*'[^']+'\)",
                f"StringStruct('FileVersion', '{version}')",
                re.sub(
                    r"StringStruct\('ProductVersion',\s*'[^']+'\)",
                    f"StringStruct('ProductVersion', '{version}')",
                    re.sub(
                        r'prodvers=\([^)]+\)',
                        f'prodvers={v_tuple}',
                        re.sub(r'filevers=\([^)]+\)', f'filevers={v_tuple}', s),
                    ),
                ),
            ),
        )

    print(f"\nAll project version references synchronized to v{version}")


if __name__ == "__main__":
    sync_versions()
