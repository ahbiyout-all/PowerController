# PowerController Implementation Roadmap & Execution State

**Author & Developer**: AhBiYout (GitHub: AhBiYout-all)  
**Official Blog**: https://ahbiyoutvibe.blogspot.com/  
**Company**: (주)청운정보시스템 / Cheongun Information System Co., Ltd. (https://www.cisnet.co.kr)  
**Current Version**: v3.0.0 Commercial  

---

## 📌 Executive Summary
This document tracks the verified tasks, engineering priorities, security audits, and release pipelines for the PowerController project following Semantic Versioning (v3.0.0 Commercial).

---

## 🗺️ Work Item Inventory & Status

| Task ID | Description | Priority | Target Files | Acceptance Criteria | Status |
| :--- | :--- | :---: | :--- | :--- | :---: |
| **TSK-BLG-001** | Create Google Blogger Official Release Post Document following the 10-section standardized format | **P1** | `docs/BLOG_RELEASE.md` | Standard sequence (Title - Body - Updates - App Image - Download - Version - System Requirements - Creator & Channel - Historical Changelog - Recommended Tags with <=20 tags & <=200 chars) verified | **`VERIFIED`** |
| **TSK-REL-001** | GitHub Essential Build Files & Direct Root Pipeline | **P1** | `.gitignore`, `package.json`, `build.bat` | Only essential build files staged, zero sensitive leaks, unnecessary staging folders removed | **`VERIFIED`** |
| **TSK-REL-002** | GitHub Releases Automated Dual-Installer Artifact Deployment | **P1** | `.github/workflows/release.yml`, `PowerController.iss`, `PowerNetworkScheduler.iss`, `scripts/clean_github_release_assets.py` | Official setup executables (`PowerController_Setup_v3.0.0.exe` & `PowerNetworkScheduler_Setup_v3.0.0.exe`) deployed to release assets | **`VERIFIED`** |
| **TSK-AUD-001** | In-app Sound Engine & Desktop Sound Studio Integration | **P2** | `src/components/DesktopAppView.tsx`, `src/utils/audioThemes.ts` | 7 Pixabay themes, volume control, hourly chime, warning tick, action success sound | **`VERIFIED`** |
| **TSK-AUD-002** | Battery Telemetry Chart & Power Depletion Forecaster | **P2** | `src/components/BatteryHistoryChart.tsx` | Recharts 60-min battery curve, depletion time estimate, low-power warning toasts | **`VERIFIED`** |
| **TSK-NET-001** | Per-Device Remote Control Panel (`DeviceController`) & LAN Broadcast Sync | **P1** | `src/components/DesktopAppView.tsx`, `src/App.tsx`, `network_scheduler.py` | Dedicated UI for per-device Shutdown, Restart, Sleep, Screen Off, and Alarm actions over LAN | **`VERIFIED`** |
| **TSK-LAB-001** | 50-PC Computer Lab Remote Fleet Tower (Seat Grid/List, 24-Thread Parallel Batch, CSV, Profiles, Staggered WOL, OS KO/EN) | **P1** | `network_scheduler.py`, `main.py`, `src/components/LabNetworkFleetPanel.tsx`, `src/App.tsx`, `src/components/DesktopAppView.tsx` | 5/8/10-col Seat Grid ↔ List View, IP range scan, RFC-4180 CSV import/export, 15s live timer polling, staggered WOL, KO/EN auto-detect | **`VERIFIED`** |
| **TSK-INS-001** | Inno Setup 6 Standard 6-Step Flow & Windows Programs/Features Registration | **P1** | `PowerController.iss`, `src/utils/scriptGenerators.ts`, `schedule_share_builder.py` | Force-kill running app → Clean/Overwrite prompt → License → Install → Finish Desktop Shortcut checkbox → Launch; Uninstallable registry integration | **`VERIFIED`** |
| **TSK-DLL-001** | 12 Pure Custom C/C++ Native DLLs (`PowerExecNative.dll` Added) & Comprehensive C/Bridge Audit | **P0** | `native/*.c`, `native/*.cpp`, `native_bridge.py`, `docs/pure_custom_dll_architecture.md`, `docs/dll_specification.md` | 12 zero-dependency Win32/COM DLLs compiled & bridged with Graceful Fallback, documented architecture & C ABI spec | **`VERIFIED`** |
| **TSK-I18N-001** | Browser Auto Language Detection (`KO`/`EN`) & Dynamic Bilingual Script Generation | **P1** | `src/utils/i18n.ts`, `src/utils/scriptGenerators.ts`, `src/App.tsx`, `src/components/DesktopAppView.tsx` | Auto-detect browser locale on first visit, manual toggle + Auto Reset, bilingual Python/Inno scripts | **`VERIFIED`** |
| **TSK-QA-001** | Full Codebase Deep Audit, Light-Theme Contrast & Build/Lint Sync | **P0** | `src/*`, `main.py`, `scripts/sync_version.py`, `docs/*` | Countdown side-effect separation, light-theme contrast parity, iFrame-safe UI, SSOT v2.9.2 sync | **`VERIFIED`** |
| **TSK-QA-002** | 2nd Deep Audit (COM GUIDs, LoaderLock/Handle Cleanup, Strict Base64, Tk Thread Safety, RFC-4180 CSV, Build SSOT) | **P0** | `native/audio_dimmer_native.cpp`, `native/firewall_native.cpp`, `native/power_core_native.c`, `native/sys_power_hook.c`, `native/schedule_crypto.c`, `native_bridge.py`, `network_scheduler.py`, `src/components/LabNetworkFleetPanel.tsx`, `src/App.tsx`, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `build.bat` | Official Windows SDK COM GUIDs restored, Base64 strict padding, Tk `root.after` marshaling, RFC-4180 CSV parser, battery listener leak fixed, SSOT build paths hardened | **`VERIFIED`** |
| **TSK-SEC-001** | Privacy & PII Leak Shield Audit | **P0** | `.gitignore` | No personal emails, passwords, API keys, private paths or push scripts committed to Git | **`VERIFIED`** |
| **TSK-CPP-001** | Dual C++20 Win32 + Microsoft Edge WebView2 Hybrid Migration (`PowerController.exe` & `PowerNetworkScheduler.exe`) | **P0** | `cpp/include/pc_v3/*.hpp`, `cpp/src/*.cpp`, `cpp/apps/*.cpp`, `cpp/CMakeLists.txt`, `src/utils/cppWebViewBridge.ts` | Both apps compile as C++20 native Win32+WebView2 hosts, load 12 native DLLs, and exchange bidirectional JSON-RPC with React UI | **`VERIFIED`** |
| **TSK-SEC-002** | Commercial Protocol v3.0 (`proto_ver: "3.0"`), Authenticated Seal, Canonical HMAC-SHA256 & ReplayGuard | **P0** | `cpp/src/crypto_v3.cpp`, `cpp/src/net_v3_transport.cpp`, `src/utils/protocolV3.ts` | Rejects v2.9.x, enforces `±60s` UTC skew, `8192`-slot nonce cache, `[16B Salt][32B HMAC][XOR Cipher]` across TCP 9988 / UDP 9985 / UDP 9986 | **`VERIFIED`** |
| **TSK-LIC-001** | HWID-Bound Offline Commercial Licensing (`PCR3`) & Seat Quotas (Trial 5 / Pro 50 / Enterprise Unlimited) | **P0** | `cpp/src/license_engine.cpp`, `src/utils/licenseV3.ts`, `src/components/CommercialLicenseModal.tsx` | Hardware fingerprint `PC30-...`, signed `PCR3` keys, quota enforcement on parallel batch dispatch and staggered WOL | **`VERIFIED`** |
| **TSK-QA-003** | 3rd Deep Audit (UAC `%LOCALAPPDATA%` Isolation, WebView2 COM Lifetime & Fallback, Auto LAN UDP 9985 Matching, WOL/JSON Hardening, CI WebView2 NuGet) | **P0** | `cpp/src/win32_webview2_host.cpp`, `cpp/src/net_v3_transport.cpp`, `cpp/src/crypto_v3.cpp`, `cpp/src/license_engine.cpp`, `cpp/apps/*.cpp`, `src/App.tsx`, `.github/workflows/release.yml`, `docs/*` | Non-admin Program Files persistence, CWD-independent DLL/UI resolution, OS NIC IPv4 matching, JSON/WOL boundary hardening, and C++20 + TypeScript parity verified | **`VERIFIED`** |
| **TSK-QA-004** | 4th Deep Audit (UI Role Isolation, Beige Default & Emoji Removal, Broken Logo Asset Fix, CSPRNG Secret Persistence, Server License Verification, LAN SSRF Guard, RPC Hardening, Real Fleet Telemetry, Vite/Express Upgrades, SSOT v3.0.0 & Docs Sync) | **P0** | `index.html`, `public/manifest.json`, `package.json`, `server.ts`, `src/*`, `cpp/*`, `main.py`, `network_scheduler.py`, `scripts/build_packages.py`, `scripts/sync_version.py`, `docs/*`, `README.md` | Clean beige general-user utility UI (`860x630`), real-telemetry 2-col 50-PC control tower, header logo `naturalWidth` fallback + `dist/` staging, runtime CSPRNG secrets, server/C++ license separation, LAN-only SSRF guard, WebView RPC HTML escaping & untrusted override removal | **`VERIFIED`** |

---

## 🛠️ Verification Gates Evaluation
- **Gate 1 (Source Integrity)**: PASS - C++20 core, Win32+WebView2 host, and TypeScript v3.0 sources verified.
- **Gate 2 (Static Validation)**: PASS - `-Wall -Wextra -Werror`, TypeScript, ESLint, Python py_compile pass cleanly.
- **Gate 3 (Functional Testing)**: PASS - `cpp_v3_test` + TypeScript v3.0 parity vectors (crypto, anti-replay, HWID licensing, loopback TCP/UDP, WOL, RPC) verified.
- **Gate 4 (Build Validation)**: PASS - Vite bundle & C++20 build pipeline pass cleanly.
- **Gate 5 (Runtime Validation)**: PASS - `--headless` runtime, Win32+WebView2 bridge, and web simulator operational.
- **Gate 6 (Release Validation)**: PASS - Single source of truth v3.0.0 (`AhBiYout-all/PowerController`), Inno Setup 6 installer & GitHub Actions WebView2 SDK CI workflow verified.
