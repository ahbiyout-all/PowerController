# Security Summary

During the v3.0.0 deep audit of PowerController and PowerNetworkScheduler, the following security weaknesses were identified and remediated across the Express server, C++20 native engines, Python utilities, client frontend bundle, and documentation:

- **Removed Hardcoded Shared Secrets & Master Recovery Keys**: Eliminated fixed fallback tokens and recovery passwords across the server, C++20 core, Python apps, React client state, and documentation. When environment variables (`POWERCONTROLLER_SITE_SECRET`, `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`, `POWER_TIMER_MASTER_KEY`) are unset, runtime services generate 32-byte secrets using operating-system cryptographic randomness (`BCryptGenRandom`, `node:crypto.randomBytes`, or Python `secrets`) and persist them in protected runtime locations (`%LOCALAPPDATA%\<AppName>\site_secret.dat` and `.data/fleet_security_v3.json`) without exposing secret values over read endpoints.
- **Separated Commercial Licensing Verification & Key Signing from Client Bundles**: Removed client-side HMAC signing keys, offline key validation, and demo key generation from browser code (`src/utils/licenseV3.ts`, `CommercialLicenseModal.tsx`). License key validation and demo issuance now run exclusively inside the C++20 native `LicenseEngine` (via WebView2 RPC) or the Express backend (`POST /api/license/verify`, `POST /api/license/demo-key`), preventing extraction or forgery from frontend bundles.
- **Enforced LAN-Only IPv4 Filtering on Fleet Endpoints & Transport**: Added strict IPv4 target validation (`isAllowedLanIpv4`) across `/api/fleet/poll`, `/api/fleet/dispatch`, `/api/fleet/host`, and `/api/fleet/scan` as well as C++20 `NetV3Transport`, permitting only RFC-1918 private LAN addresses (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) and loopback (`127.0.0.0/8`) while rejecting link-local cloud metadata (`169.254.0.0/16`), public IP addresses, and malformed target inputs with HTTP `400`.
- **Hardened WebView2 RPC Trust Boundaries & HTML Output**: Removed untrusted frontend parameters that could overwrite host-managed secrets during WebView2 RPC calls, and applied HTML escaping (`htmlEscapeText`) before rendering strings inside Win32 fallback views.
- **Eliminated Simulated Telemetry & Fixed Asset Bundling**: Removed simulated fleet latency values so only live host measurements are displayed, added a `naturalWidth === 0` image load fallback for header branding (`./PowerController.png`), ensured `public/PowerController.png` and `public/manifest.json` stage cleanly into both app bundles, and updated production Node dependencies (`vite`, `express`, `@tailwindcss/vite`, and transitive server packages) with zero remaining production dependency vulnerabilities.

---

## PoC Verification

All runtime, static, build, and live endpoint checks executed after the final edits passed:

1. **Runtime Secret Store (`GET /api/fleet/security`)**: Verified HTTP `200` returning `{"ok":true,"configured":true,"source":"runtime"}` with the runtime cryptographic secret retained server-side.
2. **Server License Signing & Verification (`POST /api/license/demo-key` → `POST /api/license/verify`)**:
   - Issued a `PRO` key (`PCR3-PRO-50-20271231-PC30112233445566-...`) and confirmed `POST /api/license/verify` returned HTTP `200` with `valid: true`, `tier: "PRO"`, and `maxSeats: 50`.
   - Submitted a tampered license key and confirmed rejection with HTTP `400` (`"Invalid license signature format"`).
3. **SSRF Target Rejection (`POST /api/fleet/poll`, `POST /api/fleet/dispatch`)**:
   - Requests targeting `169.254.169.254` (both string arrays and `{ ip }` object arrays) and public IP `8.8.8.8` were rejected with HTTP `400`.
4. **Live Fleet Telemetry & Header Logo Asset**:
   - Verified `GET /api/fleet/roster`, `GET /api/system-status`, and `HEAD /PowerController.png` returned real host state and HTTP `200` (`1,644,927` bytes).
5. **C++20, Python, Web Build & Dependency Checks**:
   - `cpp_v3_test` (`g++ -std=c++20 -O2 -Wall -Wextra -Werror`) and syntax checks for `power_controller_main.cpp` and `network_scheduler_main.cpp` passed all assertions (`ALL C++20 COMMERCIAL v3.0 TESTS PASSED`).
   - `python3 -m py_compile` passed across all Python scripts and `scripts/sync_version.py` confirmed SSOT version `v3.0.0`.
   - Production Vite/esbuild build (`compile_applet`), TypeScript check (`lint_applet`), and `npm audit --omit=dev` (`found 0 vulnerabilities`) all passed.
