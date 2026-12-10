# Security Summary

During the v3.0.0 deep audit of PowerController and PowerNetworkScheduler, the following security weaknesses were identified and remediated across the Express server, C++20 native engines, Python utilities, client frontend bundle, and documentation:

- **Removed Hardcoded Shared Secrets & Master Recovery Keys**: Eliminated fixed fallback tokens and recovery passwords across the server, C++20 core, Python apps, React client state, and documentation. When environment variables (`POWERCONTROLLER_SITE_SECRET`, `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`, `POWER_TIMER_MASTER_KEY`) are unset, runtime services generate 32-byte secrets using operating-system cryptographic randomness (`BCryptGenRandom`, `node:crypto.randomBytes`, or Python `secrets`) and persist them in protected runtime locations (`%LOCALAPPDATA%\<AppName>\site_secret.dat` and `.data/fleet_security_v3.json`) without exposing secret values over read endpoints.
- **Separated Commercial Licensing Verification & Key Signing from Client Bundles**: Removed client-side HMAC signing keys, offline key validation, and demo key generation from browser code (`src/utils/licenseV3.ts`, `CommercialLicenseModal.tsx`). License key validation and demo issuance now run exclusively inside the C++20 native `LicenseEngine` (via WebView2 RPC) or the Express backend (`POST /api/license/verify`, `POST /api/license/demo-key`), preventing extraction or forgery from frontend bundles.
- **Enforced LAN-Only IPv4 Filtering on Fleet Endpoints & Transport**: Added strict IPv4 target validation (`isAllowedLanIpv4`) across `/api/fleet/poll`, `/api/fleet/dispatch`, `/api/fleet/host`, and `/api/fleet/scan` as well as C++20 `NetV3Transport`, permitting only RFC-1918 private LAN addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) and loopback (`127.0.0.0/8`) while rejecting link-local cloud metadata (`169.254.0.0/16`), public IP addresses, and malformed target inputs with HTTP `400`.
- **Hardened WebView2 RPC Trust Boundaries & HTML Output**: Removed untrusted frontend parameters that could overwrite host-managed secrets during WebView2 RPC calls, and applied HTML escaping (`htmlEscapeText`) before rendering strings inside Win32 fallback views.
- **Eliminated Simulated Telemetry & Fixed Asset Bundling**: Removed simulated fleet latency values so only live host measurements are displayed, added an inline `<PowerControllerLogo />` branding fallback, ensured `public/PowerController.png` and `public/manifest.json` stage cleanly into both app bundles, and updated production Node dependencies (`vite`, `express`, `@tailwindcss/vite`, and transitive server packages) with zero remaining production dependency vulnerabilities.
- **6th Deep Audit — Persistent Session, Pairing, Offline Queue, Rules Sync & SSOT Version Fixes (`v3.0.0`)**:
  - **DHCP-Resilient Offline Queue Matching (`network_scheduler_main.cpp`, `server.ts`)**: `flushPendingQueueForHost`, UDP `9986` beacon listeners, and `/api/fleet/poll` now match queued commands by both IPv4 and `hwid` so DHCP address changes still deliver queued actions and update host records.
  - **`--headless` Timer Countdown & Pairing Request Visibility (`power_controller_main.cpp`)**: Implemented live 1-second timer countdown and deadline mode execution (`force_close` honored) in `--headless` mode, and added `"active": true` to `buildPairingStateJson`'s `pending_request` payload.
  - **Remote Rules & Fleet Telemetry Parity (`network_scheduler_main.cpp`, `server.ts`, `DesktopAppView.tsx`)**: Forwarded `days_csv` and `force_close` through `sync_device_rules` and `/api/fleet/rules/sync`, normalized empty `replace("[]")` and `delete` cache/count updates, populated `timerPaused`/`paired`/`samePcLinked`/`sessionConnected` on `/api/fleet/scan` and `/api/fleet/poll`, and unified `samePcLinked` / `samePcAnchorActive` hydration in `DesktopAppView`.
  - **Strict SSOT Version Sync & Docs Alignment (`native/firewall_native.cpp`, `build_all_platforms.bat`, `sync_version.py`, `.github/workflows/release.yml`, `README.md`, `docs/*`)**: Upgraded `NativeBatchRemoveSuite` fallback version to `L"3.0.0"`, preserved `set "APP_VER=%%i"` in `build_all_platforms.bat` (`count=1`), documented TCP `9989` persistent sessions & P-256 ECDH + SAS pairing in release templates, and synchronized all 20 `/docs/` files to `v3.0.0`.

---

## Verification

All static, unit, integration, and build checks executed after final edits passed:

1. **C++20 Unit, Crypto, Pairing & Loopback Socket Tests (`cpp_v3_test`)**:
   - Compiled `cpp_v3_test`, `power_controller_main.cpp`, and `network_scheduler_main.cpp` with `g++ -std=c++20 -O2 -Wall -Wextra -Werror` cleanly (0 errors/warnings).
   - Passed all 6 C++20 test suites (`ALL C++20 COMMERCIAL v3.0 TESTS PASSED`), including Ephemeral P-256 ECDH, 4-digit SAS derivation, `PairingHandler` approval/disconnect secret rotation, and Persistent TCP `9989` bidirectional session push.
2. **SSOT Version Sync & Python Syntax Verification**:
   - Executed `python3 scripts/sync_version.py` twice consecutively, confirming idempotent `v3.0.0` sync across TypeScript, C++20, native DLLs, Inno Setup installers, batch/shell scripts, workflows, and changelogs, plus `python3 -m py_compile` across all root and `scripts/*.py` files.
3. **Production Web Build & TypeScript Validation**:
   - Passed Vite production bundle (`compile_applet`) and TypeScript static check (`lint_applet` / `tsc --noEmit`) with zero errors.
4. **Prior Live Express Endpoint Checks (Pre-Documentation Pass)**:
   - Runtime secret store (`GET /api/fleet/security`), server `PCR3` signing/tamper rejection (`/api/license/demo-key`, `/api/license/verify`), LAN SSRF target rejection (`169.254.169.254`, `8.8.8.8` -> HTTP `400`), live fleet roster/status endpoints, and `npm audit --omit=dev` (0 vulnerabilities) were verified in the runtime pass.
