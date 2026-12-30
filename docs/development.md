# PowerController 개발 가이드 (Development Documentation)

이 문서는 **PowerController v3.6.2 Commercial**의 C++20 Win32+WebView2 하이브리드 아키텍처, `/cpp/` 코어 엔진, 양방향 JSON-RPC 브리지 및 개발 환경 구축 방법을 안내하는 기술 문서입니다. 

---

## 1. 프로젝트 개요 (Overview)

PowerController v3.6.2은 초경량 네이티브 C++20 윈도우 호스트와 모던 웹 인터페이스를 결합한 **상용 Win32 + Microsoft Edge WebView2 하이브리드 애플리케이션**입니다.
*   **프론트엔드**: React 19 + Vite (`^6.4.6`) + TypeScript + Tailwind CSS v4 기반 SPA (`dist/index.html`로 번들링되어 WebView2 내장 렌더링) + `src/utils/protocolV3.ts` / `licenseV3.ts` (RPC·API 클라이언트) / `cppWebViewBridge.ts` / `uxHelpers.ts`. 최초 실행 기본 테마는 `beige`이며 이모지 없는 고대비 UI를 사용합니다.
*   **백그라운드 & 네이티브 데스크톱 호스트 (`C++20`)**: `PowerController.exe` (`cpp/apps/power_controller_main.cpp`, `860×630` 일반 사용자 유틸리티) 및 `PowerNetworkScheduler.exe` (`cpp/apps/network_scheduler_main.cpp`, 50대 LAN 관제 타워) — Win32 COM + WebView2 환경과 **9대 핵심 순수 창작 C++ DLL(`NativeHardwareSuite`)** 직결 구동.
*   **Express 서버 브리지 (`server.ts`)**: Express v4 (`^4.22.3`) 기반 실 LAN 폴링/배치(`/api/fleet/poll`, `/api/fleet/dispatch`, `/api/fleet/rules*`, `/api/fleet/timer-control`, `/api/fleet/pending-queue`, `isAllowedLanIpv4` SSRF 가드), 5초 주기 25s stale 호스트 리퍼, RFC 6455 `/ws/fleet` 실시간 WebSocket 허브(CSWSH 검증 및 Ping/Pong 에코), CSPRNG 시크릿 저장소(`/api/fleet/security`, 선택적 `POWERCONTROLLER_MASTER_KEY` 상수시간 확인 키 보호) 및 서버 전용 `PCR3` 라이선스 검증(`/api/license/verify`) 제공.
*   **데이터 지속성 아키텍처**: `Win32WebView2Host::writableDataPath()` 기반 `%LOCALAPPDATA%\PowerController\` 및 `%LOCALAPPDATA%\PowerNetworkScheduler\` 경로 격리(`WebView2Cache`, `.lic`, `site_secret.dat`, `pairing_state_v3.json`, `pending_queue_v3.json`, `power_scheduler_rules.json`, `fleet_roster_v3.json`)와 동일 PC 공유 앵커(`%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat`)로 `Program Files` UAC 권한 오류 원천 해결 (`portable.flag` 존재 시 실행 폴더 저장).
*   **Commercial v3.0 암호화 & 연결·라이선스 파이프라인**: `CryptoV3` (`[16B Salt][32B HMAC][XOR Cipher]`, Canonical HMAC-SHA256, 깊이 인식 JSON 파서, NIST P-256 ECDH + 4자리 SAS 페어링), `ReplayGuard` (`±300s` UTC / `600s` TTL / `8192` 논스 캐시, `v2.9.x` 차단), `NetV3Transport` (TCP `9988` 에이전트 / TCP `9989` 상시 세션 / TCP `9990` 페어링 허브 / UDP `9985`/`9986` 다중 NIC, 시크릿 회전 시 세션 즉시 종료, 오프라인 대기 큐), HWID 바인딩 `LicenseEngine` (`PCR3`, Trial 5대 / Pro 50대 / Enterprise 무제한).
*   **배포 패키징 엔진**: CMake + Visual Studio/MinGW (`scripts/build_packages.py --cpp-only` / 얇은 래퍼 `build_cpp.bat`) + `scripts/build_packages.py` + Windows 표준 Inno Setup 6 이중 인스톨러(`PowerController.iss`, `PowerNetworkScheduler.iss`).
*   **라이선스 체계**: 한국어 및 영어 2종류 표준 약관(`docs/LICENSE_ko.txt`, `docs/LICENSE_en.txt`) 및 상용 HWID 라이선스 모델 병행.
*   **버전 관리 표준**: Semantic Versioning 2.0.0 (MAJOR.MINOR.PATCH) 3단계 규약 준수.

---

## 2. 프로젝트 폴더 구조 (Directory Structure)

```text
├── cpp/                          # Commercial v3.6.2 C++20 Win32 + WebView2 네이티브 코어
│   ├── include/pc_v3/            # crypto_v3.hpp, license_engine.hpp, net_v3_transport.hpp, system_telemetry.hpp, win32_webview2_host.hpp
│   ├── src/                      # SHA-256/HMAC/Seal/ReplayGuard, HWID 라이선스, 소켓, 실측 OS 텔레메트리(active_processes), WebView2 COM 호스트
│   ├── apps/                     # power_controller_main.cpp (수신기), network_scheduler_main.cpp (관제 타워)
│   ├── tests/                    # cpp_v3_test.cpp (암호 벡터, 리플레이 방어, 라이선스, 루프백 TCP/UDP/WOL/RPC·프로세스 텔레메트리 검증)
│   └── CMakeLists.txt            # C++20 CMake 빌드 정의 (WebView2 SDK 자동 탐지)
├── src/                          # React + TypeScript 프론트엔드 소스코드
│   ├── components/               # UI 컴포넌트 (timer/*[PreShutdownGuardCard, AutoDeferAlertBanner 등], desktop/, compact/, update/, settings/, scheduler/, fleet/, LabNetworkFleetPanel, TopRightAlarmClock, DesktopAppView 등)
│   ├── hooks/                    # useSystemTelemetry, usePreShutdownGuards, useCommercialSecurity, useWebSafetyMonitors, useDesktopController, useCompactWidgetPrefs, useBackupRestoreSync, useLabNetworkFleet 등
│   ├── utils/                    # i18n.ts, protocolV3.ts, licenseV3.ts, cppWebViewBridge.ts, uxHelpers.ts, quickPresets.ts, scheduleTimeline.ts, preShutdownGuards.ts, backup/*, backupHelpers.ts
│   ├── types.ts                  # 전체 앱 공용 TypeScript 타입 정의 (APP_VERSION='3.6.2', DraftSettingsState 등)
│   ├── App.tsx                   # 메인 애플리케이션 상태 관리 및 WebView2 RPC 연동
│   └── index.css                 # Tailwind CSS 글로벌 스타일시트
├── native/                       # 9대 핵심 순수 창작 저수준 C++(`extern "C"` ABI) 네이티브 DLL 소스
│   └── ... (PowerCoreNative, NetBeaconEngine, FirewallNative, SysPowerHook, ScheduleCrypto, LowLevelInputIdleNative, CommanderTcpDispatcherNative, CommanderPingScannerNative, PowerExecNative)
├── docs/                         # 공식 기술 및 사용자 문서 폴더 (SemVer 체계)
├── scripts/                      # sync_version.py, build_packages.py, clean_github_release_assets.py
├── build_cpp.bat                 # scripts/build_packages.py --cpp-only 호출용 얇은 래퍼
├── PowerController.iss           # 일반 사용자용 Inno Setup 6 인스톨러 스크립트
├── PowerNetworkScheduler.iss     # 50대 네트워크 관제용 Inno Setup 6 인스톨러 스크립트
├── server.ts                     # Express v4 + Vite 개발 서버 및 실 LAN/라이선스/시스템 상태 API
├── package.json                  # Node.js 패키지 의존성 및 단일 버전 원천 ("version": "3.6.2")
└── vite.config.ts                # Vite 번들러 설정 (base: './' WebView2 상대 경로)
```

---

## 3. 핵심 아키텍처 및 연동 흐름 (System Architecture v3.6.2)

```
┌──────────────────────────────────────────┐   WebView2 RPC    ┌──────────────────────────────────────────┐
│     React UI (dist/index.html / Vite)    │ ◄───────────────► │  Win32WebView2Host (C++20 Native Host)   │
│  - real-time timer · 50대 관제 · 페어링  │  postMessage      │  - CryptoV3 (P-256 ECDH + SAS + Replay)│
│  - 상용 HWID 라이선스 모달 (PCR3)        │  + HostEvents     │  - LicenseEngine (5 / 50 / Unlimited)    │
│  - protocolV3.ts / licenseV3.ts          │                   │  - NetV3Transport (TCP 9988/9/90,UDP 5/6)│
│  - cppWebViewBridge.ts                   │                   │  - 9대 핵심 Native DLL + %LOCALAPPDATA%  │
└──────────────────────────────────────────┘                   └──────────────────────────────────────────┘
```

---

## 4. 프론트엔드 주요 아키텍처 설계

### A. 환경설정 안전 버퍼링 (Settings Transaction Pipeline)
설정 창 조작 중 발생하는 불필요한 상태 전파 및 오작동을 방지하기 위해 `DraftSettingsState` 버퍼링 구조를 채택했습니다:

```typescript
// src/types.ts
export interface DraftSettingsState {
  theme: Theme;
  soundTheme: SoundTheme;
  hourlyChime: boolean;
  startupTasksAlert: boolean;
  widgetDesign: CompactWidgetDesign;
  widgetWidth: number;
  clockFontSize: number;
  timerFontSize: number;
  showCurrentTimeCompact: boolean;
  widgetOpacity: number;
  mainOpacity: number;
  selectedFont: string;
  graceSeconds: number;
  forceCloseEnabled: boolean;
}
```
*   설정 창 진입 시 현재 전역 상태를 복제하여 `draftSettings`를 초기화합니다.
*   `handleConfirmSettings` 호출 시에만 실제 전역 상태(`theme`, `widgetWidth`, `forceCloseEnabled` 등)로 커밋(Commit)되며 `localStorage`에 일괄 저장됩니다.
*   `handleCancelSettings` 호출 시 버퍼를 폐기하여 이전 설정을 100% 안전하게 보존합니다.

### B. 상단 고정 컴팩트 위젯 렌더러 (`CompactWidget.tsx`)
*   `widgetDesign` 속성에 따라 `standard`(네온 링), `minimal_bar`(슬림 바) 2종의 렌더링 파이프라인을 분기 실행합니다(구버전 Schema v1 `cyber`/`cyber_hud`/`retro`/`retro_led`/`minimal`/`clean_card` → `standard`, `slim` → `minimal_bar` 자동 정규화 포함).
*   `white` / `beige` 라이트 테마 활성 시 고대비 텍스트/배지 팔레트로 동적 전환되며, 모든 디자인에서 설정 드로어(`renderConfigDrawer`)가 정상 개폐됩니다.
*   인라인 스타일을 통해 `widgetWidth`, `clockFontSize`, `timerFontSize`를 실시간으로 가변 바인딩하여 픽셀 단위 렌더링 왜곡 없는 최적의 타이포그래피 비율을 유지합니다.

### C. 사운드 합성 엔진 (Web Audio API & Hourly Chime)
*   외부 오디오 파일 없이 `window.AudioContext`를 사용하여 주파수 오실레이터(`OscillatorNode`)와 게인 엔벨로프(`GainNode`)로 음향을 직접 실시간 합성합니다.
*   **정각 알림 차임벨 (`playHourlyChimeSound`)**:
    *   E5(659.25Hz) ➔ C5(523.25Hz) ➔ D5(587.33Hz) ➔ G4(392.00Hz)로 이어지는 4음계 웨스트민스터 차임 리프를 감쇠 합성하여 재생합니다.

### D. 강제 종료 플래그 (`/f`) 및 프로세스 보호 파이프라인
*   **C++20 코어 (`power_controller_main.cpp`, `PowerExecNative.dll`)**: `state.prefs.force_close`(기본값 `true`)를 `agent_prefs.json`에 영속화하고, `RegFlushKey(HKEY_CURRENT_USER)` 레지스트리 동기화(`preShutdownSync()`) 직후 `PowerExecNative::NativeExecuteSystemShutdown(..., force=true, ...)` 및 `EWX_FORCE` 네이티브 전원 API를 호출해 서브프로세스 없이 즉시 집행합니다.
*   **React & WebView2 동기화**: 타이머 화면 퀵 체크박스, 환경설정 모달, 완료 오버레이 배지 및 `save_agent_prefs` / `sync_timer_state` RPC 간 실시간 동기화를 유지합니다.

### E. 개발 서버 포트 커스터마이징 및 충돌 방지 (`server.ts`)
*   `process.env.CUSTOM_PORT` 환경변수를 우선 참조하여 포트 3000 충돌 시에도 4000, 5000 등 원하는 포트로 Vite 개발 서버를 즉시 기동할 수 있습니다.
*   `package.json`의 `"dev:4000"`, `"dev:5000"` 스크립트로 원클릭 실행을 지원합니다.
*   관제 공유 시크릿 회전 보호를 위해 서버 환경변수 `POWERCONTROLLER_MASTER_KEY`를 설정할 수 있으며, 설정 시 `GET /api/fleet/security`가 `masterKeyRequired: true`를 반환하고 웹·데스크톱 설정 모달에서 운영자 확인 키 입력란을 자동 노출합니다.

### F. 번들 최적화 및 코드 스플리팅 (`vite.config.ts`)
*   `manualChunks` 설정을 통해 `react`/`react-dom`을 `vendor-react.js`로, `lucide-react`를 `vendor-icons.js`로, `motion`을 `vendor-motion.js`로 독립 분할합니다.
*   프로덕션 번들에서 디버깅 소스맵을 배제(`sourcemap: false`)하여 로딩 속도와 보안성 동시 향상.

### G. 단일 원천(Single Source of Truth) 버전 자동 동기화 (`scripts/sync_version.py`)
*   `package.json`의 `"version"`을 유일한 기준 버전으로 삼아 `src/types.ts`, `cpp/` 헤더(`win32_webview2_host.hpp`, `self_updater.hpp`/`.cpp`) 및 앱, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `build_cpp.bat`, `Register_Firewall_Rules.bat`, `scripts/build_all_platforms.bat`, `.github/workflows/release.yml`, `index.html`, `public/manifest.json`, `PowerController.iss`, `PowerNetworkScheduler.iss`, `docs/PATCHNOTES.md`, `docs/patch_notes.md`, `README.md`의 버전을 일괄 정합 동기화.

### H. GitHub Releases 실시간 업데이트 배너 (`GitHubUpdateBanner.tsx`)
*   GitHub REST API(`https://api.github.com/repos/AhBiYout-all/PowerController/releases/latest`)를 비동기 호출하여 신규 릴리즈 발견 시 상단 알림 바 및 다운로드 모달 렌더링.

### I. 브라우저 언어 자동 감지 & 폰트 선택지 (`i18n.ts` + `WebSettingsSystemSections.tsx`)
*   최초 진입 시 `navigator.language`를 검사해 `ko`/`en` 기본 언어를 자동 선택하며(`source: 'auto'`), 사용자가 수동 전환(`'manual'`)하거나 `Auto Reset`으로 자동 감지 상태로 되돌릴 수 있습니다.
*   Web UI 폰트는 `font-sans`, `font-segoe`, `font-malgun`, `font-mono` 4종으로 단순화되어 Web Dashboard와 Desktop Native UI 전반에 즉시 반영됩니다.

---

## 5. 빌드 및 배포 절차

```bash
# 1. 의존성 설치 및 린트 검증
npm install
npm run lint

# 2. 프로덕션 빌드 (Vite SPA + esbuild Server)
npm run build

# 3. C++20 바이너리 + 9대 핵심 DLL + 이중 Inno Setup 인스톨러 일괄 빌드 (`build_cpp.bat`은 `--cpp-only` 래퍼)
python scripts/build_packages.py --cpp-only
python scripts/build_packages.py

# 4. 단위 테스트 · API 통합 테스트 · C++20 코어 테스트 (`101/101` 단위, `6/6` API, `12/12` C++20)
npm test && npm run test:api && npm run test:cpp

# 5. 단일 버전 동기화 및 GitHub Releases 태그 푸시
python scripts/sync_version.py
git tag v3.6.2 && git push origin main v3.6.2
```

---

## 6. 버전 관리 및 패치노트 자동화 규칙

*   코드 수정 시 **Semantic Versioning** 규칙에 따라 `MAJOR.MINOR.PATCH` 단계를 판별합니다.
*   `package.json`의 버전을 변경한 후 `python scripts/sync_version.py`를 실행하여 프로젝트 전반의 버전 리소스를 일괄 갱신합니다.
*   `docs/PATCHNOTES.md`, `docs/patch_notes.md`, `docs/WorkLog.md`, `docs/ROADMAP.md`, `docs/BLOG_RELEASE.md`, `docs/network_scheduler_protocol.md`, `docs/GITHUB_GUIDE.md`의 최신 변경 이력을 상호 동기화합니다.
