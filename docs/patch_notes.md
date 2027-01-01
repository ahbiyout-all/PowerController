# PowerController 패치 노트 (Patch Notes)

본 문서는 **PowerController**의 릴리즈 패치 및 최신 업데이트 내역을 제공합니다. 
본 프로젝트는 **Semantic Versioning (MAJOR.MINOR.PATCH)** 3단계 규약에 따라 버전과 변경 이력을 투명하게 관리합니다.

---

## [v3.6.3] - 2027-01-01 (전수 자아성찰 Deep Audit · 보안/RBAC/페어링 하드닝 · 스테일 클로저 및 상태 동기화 수정)

### 🔧 1. 보안 · RBAC · 페어링 · 안정성 종합 감사 수정
- **보안 & RBAC (`lanPairingListener.ts`, `network_scheduler_main.cpp`, `operatorAuth.ts`, `fleetSecurityRoutes.ts`, `fleetRosterRoutes.ts`, `fleetRulesRoutes.ts`, `auditLog.ts`)**: `pair_confirm` 상태/만료/HWID/공개키 검증, 마지막 `admin` 강등 차단, `upsertUser` 시 기존 세션 무효화 및 본인 변경 자동 로그아웃, 감사 로그 호출자 사전 캡처, CSV 수식 인젝션 방어, `/api/fleet/rules`·`/api/fleet/poll` `viewer` 권한 가드 및 Bearer 헤더 통일.
- **프런트엔드/서버 동기화 & UX (`useDesktopHostSync.ts`, `useDesktopController.ts`, `DesktopSettingsModal.tsx`, `WebSimulatorOverlay.tsx`, `WebTimerControlTab.tsx`, `WebLogsTab.tsx`, `CommercialLicenseModal.tsx`, `DesktopSettingsTab.tsx`, `DesktopOverlays.tsx`)**: ref 기반 스테일 클로저 해소, `isSelf` 미변경 시 배열 재할당 방지, 설정 부분 저장 `baselineRef` 갱신, `POST /api/fleet/host` HWID 병합 시 온라인 프로브 상태 보존, `soundEngine.previewPlay` 전환, 일시정지 남은 시간 표시, `localStorage` 오류 보호 및 복사 타이머 정리(`122/122` 단위 · `8/8` API · C++20 `13/13`).

---

## [v3.6.2] - 2026-12-29 (한글 호스트명 UTF-8 복구 · 가상 NIC 필터링 및 실사용 LAN IP 단일 관제)

### 🔧 1. 한글 깨짐(`◆x◆-123`) & 다중 가상 IP 중복 노출 해결 (`TS-48-01`, `testUtf8AndActiveLanFiltering`)
- **Windows Unicode 호스트명 UTF-8 변환 (`crypto_v3.hpp/.cpp`, `net_v3_transport.cpp`, `networkUtils.ts`)**: `GetComputerNameExW`/`GetComputerNameW`/`GetNameInfoW` + `CP_ACP` → `CP_UTF8` 정규화(`normalizeToUtf8`, `jsonEscape`)로 한글 호스트명의 `U+FFFD` 치환 깨짐을 방지하고, `choosePreferredHostname` / `mergeHostnameField`로 손상 문자열 덮어쓰기 차단.
- **가상 어댑터 필터링 & 실사용 LAN 대역 우선 선택 (`net_v3_transport.cpp`, `lanTransport.ts`, `power_controller_main.cpp`)**: `GetAdaptersAddresses(GAA_FLAG_INCLUDE_GATEWAYS)` 및 `/proc/net/route`를 통해 `WSL`/`Hyper-V`/`VirtualBox`/`VMware`/`Docker`/`Tailscale`/`Loopback` 가상 인터페이스를 제외하고 기본 게이트웨이 물리 LAN IP를 우선 선택·브로드캐스트.
- **동일 HWID 중복 행 자동 병합 (`network_scheduler_main.cpp`, `lanListeners.ts`, `lanBeaconListener.ts`, `lanSessionListener.ts`, `fleetDiscoveryRoutes.ts`, `fleetRosterRoutes.ts`, `server.ts`)**: 비콘·TCP `9989` 세션(`reported_ip`)·LAN 탐지·디스크 로드 시 동일 `HWID`의 루프백/가상 IP 중복을 실사용 LAN IP 단일 행으로 통합(`102/102` 단위 · `6/6` API · C++20 `13/13`).

---

## [v3.6.1] - 2026-12-29 (전수 자아성찰 Deep Audit · Win32 MSVC 컴파일 수정 · 데스크탑 시계/정시 예약 동기화 · 마스터 키 UI · 9대 DLL 문서 일원화)

### 🔧 1. Deep Audit 수정 & 문서/버전 SSOT 일원화 (`TS-47-01`, `TS-08-05`)
- **C++20 Win32 & 데스크탑 시계 동기화 (`cpp/src/win32_webview2_host.cpp`, `cpp/apps/power_controller_main.cpp`)**: `paintDesktopClockOverlay` `std::min(int, LONG)` → `static_cast<int>(sz.cx)` MSVC/MinGW 컴파일 오류 수정 및 `9-DLL` 주석 정합화, `sync_timer_state` RPC 수신 시 `DesktopClockConfig` 즉시 갱신·렌더링 반영.
- **웹·데스크톱 타이머/정시 예약/스케줄러 UX 수정 (`useWebTimerController.ts`, `App.tsx`, `useDesktopTimerState.ts`, `SchedulerRuleForm.tsx`, `DesktopSchedulerHistoryTabs.tsx`)**: Web `schedule` 대기 상태 실시간 15초 카운트다운 sync/reset 추가, 웹 `TopRightAlarmClock` 규칙 전달, 일시정지 프리셋·웹 미리보기 영속화·요일 멀티 선택 필·빈 제목 인라인 검증·클립보드 오류 안내 반영.
- **마스터 키 UI & 9대 DLL 문서·회귀 테스트 정비**: `useCommercialSecurity.ts`, `WebSettingsSystemSections.tsx`, `DesktopSettingsModal.tsx`에 조건부 `masterKeyRequired` 확인 키 입력 UI 연결, `scripts/build_packages.py`·`README.md`·`docs/` 22개 파일 `9대 핵심 DLL`·`v3.6.1` 일원화 및 `TS-47-01`/`TS-08-05` 추가 (`101/101` 단위 · `6/6` API · C++20 `12/12`).

---

## [v3.6.0] - 2026-12-29 (C++ RPC/스텁 정리 · 미사용 패키지 제거 · 위젯/폰트 단순화 · 중복 푸터 제거 · 라이선스 고지 보완)

### 🧹 1. 정리 및 경량화 요약
- **데드 C++ RPC 및 Eco 밝기 호출 제거**: `generate_demo_license`, `simulate_replay_test`, `set_always_on_top`, `set_display_brightness`, `set_system_mute` 핸들러와 `setHardwareBrightness`/`setMasterMute` 스텁을 제거하고, Eco 모드 설명/로그를 플로팅 위젯 디밍 전용(OS 밝기 제어 미포함)으로 수정.
- **미사용 패키지 제거**: `@google/genai`, `dotenv`, `recharts` 및 `vite.config.ts`의 `vendor-charts` 청크 규칙 제거.
- **위젯/폰트/푸터 단순화**: 컴팩트 위젯 스킨을 5종 → 2종(`standard`, `minimal_bar`, 구버전 Schema v1 자동 호환)으로, 폰트 선택지를 14종 → 4종으로 축소하고 중복 푸터(`WebTimerAuthorFooter`, `DesktopSettingsDeveloperCard`) 삭제.
- **라이선스 한계 고지**: `CommercialLicenseModal`에 공유 HMAC 비밀키(`POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`) 환경 요구 사항 및 개별 로컬 키 환경 한계 명시.

---

## [v3.5.0] - 2026-12-29 (위험·중복·레거시 기능 정리 · ±300s 오프라인 LAN 허용 · 9대 핵심 DLL 정예화)

### 🧹 1. 정리 및 경량화 요약
- **위험·중복 기능 제거**: 가짜 클릭-해제 `DesktopSessionLockOverlay`, 확인 우회 중복 창 `DesktopDeviceControllerWindow`, 미인증 `POST /api/license/demo-key` 및 공격 시뮬레이션 버튼 3종 제거.
- **LAN 시계 오차 허용**: Protocol v3.0 `ReplayGuard` 허용 범위를 `±60s / 120s TTL` → **`±300s / 600s TTL`**로 확대.
- **레거시 제거**: Python/Tkinter 스택, `build.bat`, `version_*.txt`, `PackagerGuide`, `scriptGenerators`, `DesktopSharedScheduleWindow`, `SmartAdvisorModal`, `CommandCopier`, `BatteryHistoryChart`, `PowerSimulator`, 및 저가치 DLL 3종(`DiskFlushNative`, `AudioDimmerNative`, `DisplayDdcNative`) 제거.
- **사운드·UX 경량화**: 사운드 테마를 `classic` · `urgent` 2종으로 축소(구버전 백업은 `classic` 자동 호환), `WebSimulatorOverlay`를 정직한 완료 안내 모달로 교체.

---

## [v3.4.0] - 2026-12-28 (데스크탑 상단 OS 독립 알람 시계 오버레이 · Win32 Topmost Window · Schema v1/프로토콜 v3.0 호환 & 111/111 테스트)

### 🖥️ 1. 알람 시계 OS 데스크탑 상단 독립 오버레이 전환 (`TS-45`, `TS-46`, `BK-11`)
- **네이티브 Win32 데스크탑 상단 오버레이 (`win32_webview2_host.hpp/.cpp`, `webview2_rpc_router.cpp`, `CMakeLists.txt`, `build_packages.py`)**: `PowerController.exe`에서 `WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED | WS_EX_NOACTIVATE` + `SPI_GETWORKAREA` 기반 GDI 더블버퍼 오버레이 창을 구동해 트레이 상주 중에도 데스크탑 상단에 시계·카운트다운·다음 알람을 상시 표시(드래그·더블클릭 복원·우클릭 컨텍스트 메뉴 지원).
- **앱 내부 시계 제거 & 양방향 동기화 (`DesktopMainUtilityWindow.tsx`, `DesktopOverlays.tsx`, `WebExplorerModals.tsx`, `useDesktopHostSync.ts`, `useWebRuntimeSync.ts`)**: 앱 탭 스트립 내부 시계를 제거하고 WebView2 환경에서는 DOM 오버레이를 숨기며 `sync_desktop_clock` / `get_desktop_clock` / `desktop_clock_action`으로 실시간 양방향 연동(브라우저 미리보기에서는 화면 최상단 `top-2` 기준 동작).
- **헬퍼·설정 호환 & 검증 (`alarmClockHelpers.ts`, `AlarmClockOptionsCard.tsx`)**: 기본값 `'top-center'` / `'desktop-top'` 승격 + 레거시 `'docked'` 호환, `computeNextAlarmForDesktopClock` 데스크톱/웹 스케줄 공용 계산, 확장 시나리오(`TS-46`, `BK-11`, C++20 `testDesktopClockRpcExpanded`), Schema v1/프로토콜 v3.0 100% 호환, `npm test` **111/111**, API **5/5**, C++20 **12/12** 통과.

---

## [v3.3.3] - 2026-12-28 (전수 자아성찰 Deep Audit · 매니페스트 검증·오류 분류·부분 파일 정리·이중 UAC 차단·docs 일원화 & 108/108 테스트)

### 🛡️ 1. 자동 업데이트 매니페스트 검증 · 모달/브리지/C++ 결함 수정 (`TS-43`, `TS-44`)
- **TS 매니페스트·오류 분류 (`updateHelpers.ts`, `useGitHubReleaseCheck.ts`)**: `validateReleaseManifest`, `PowerNet(work)Scheduler` 이중 별칭 SHA-256 격리, `AbortController`(12초)·`inFlightRef` 가드, `UPDATE_STATUS_SYNC_EVENT`, `classifyUpdateError`.
- **Web/Desktop UI & 모달 (`WebSettingsModal`, `WebSettingsSystemSections`, `DesktopOverlays`, `UpdateModal`, `UpdateModalSections`, `GitHubUpdateBanner`)**: 실시간 상태/오류/경고 표시, `Escape` 격리, 데스크톱 `checkError` 전달, `assetMissing` 404 URL 합성 차단, 진행률 클램핑, 클립보드 예외/타이머 정리, 메시지 중복 제거, 배너 URL 검증.
- **브리지 & C++20 코어 (`cppWebViewBridge.ts`, `cpp/src/self_updater.cpp`)**: `{ ...params, id, method }` 키 보호, `failAndCleanup` 부분 다운로드 삭제 & 플러시 검사, 고유 쓰기 프로브 파일명, `ShellExecuteExW` 폴백 이중 UAC 취소 프롬프트 제거.
- **문서·버전 SSOT**: `docs/` 기술 문서 `v3.2.1` 잔류 표기 `v3.3.3` 일괄 갱신, `package.json` `3.3.3` 전 스택 멱등 동기화 완료 (`npm test` **108/108**, API **5/5**, C++20 **10/10**).

---

## [v3.3.2] - 2026-12-28 (자동 업데이트 Win10 TLS·프록시 우회·쓰기 프로브·S3 호스트·오류 UI 노출 & 106/106 테스트)

### 🔧 1. 자동 업데이트(Self-Updater) Windows 환경 추가 결함 수정 (`TS-42-02`)
- **`winHttpFetch` 안정화 (`cpp/src/self_updater.cpp`)**: Win10 TLS 1.3(`0x2000`) 강제 제거(OS 기본 협상 + 실패 시 TLS 1.2 재시도), 프록시/연결 오류 시 `WINHTTP_ACCESS_TYPE_NO_PROXY` 자동 재시도, `AUTO_PROXY_SERVICE_ERROR`/`AUTODETECTION_FAILED` 라벨 추가.
- **S3 리다이렉트·쓰기 프로브·실행 힌트 (`cpp/src/self_updater.cpp`)**: `github-production-release-asset-<hex>.s3.amazonaws.com` 정밀 허용, `isWritableDirectory`로 읽기 전용 `updates_dir` 즉시 `%TEMP%` 폴백, `ShellExecuteExW` 권한/파일 없음/손상 힌트 추가.
- **업데이트 확인 오류 UI (`useGitHubReleaseCheck.ts`, `UpdateModal.tsx`, `GitHubUpdateBanner.tsx`)**: 실패 시 `"최신 상태"` 대신 `checkError`(`확인 실패`) 배지 및 HTTP/WinHTTP 원인 안내 표시.
- `package.json` `3.3.2` SSOT 전 스택 동기화 완료, `npm test` **106/106**(`unit 85 + scriptGenerators 11 + backupHelpers 10`), API **5/5**, C++20 **10/10** 통과. *(Windows 빌드 재컴파일 및 GitHub Release 공개 자산 업로드 필요.)*

---

## [v3.3.1] - 2026-12-27 (자동 업데이트 실패 근본 원인 수정 · Deep Audit · 릴리스 SHA-256 자동 삽입 & 105/105 테스트)

### 🔧 1. 자동 업데이트(Self-Updater) 근본 결함 수정 (`TS-42`)
- **`isTrustedReleaseUrl` 서명 URL 차단 수정 (`cpp/src/self_updater.cpp`)**: 쿼리 스트링(`?` 이후)의 `&`만 허용하고 경로의 `&`·`..`·`#`는 차단, 최대 URL 길이 `4096`자로 확장, `parseReleaseApiJson` `"assets"` 배열 한정 스캔 및 쿼리/프래그먼트 제거.
- **WinHTTP · COM STA · 파일 처리 · UI 수정 (`self_updater.cpp`, `win32_webview2_host.cpp`, `UpdateModal.tsx`, `useGitHubReleaseCheck.ts`)**: `AUTOMATIC_PROXY`·TLS 1.2/1.3·수동 리다이렉트(6홉)·오류 코드 진단, `ScopedComSta` 및 `ShellExecuteExW` 폴백(양쪽 오류 코드 보고), `%TEMP%` 폴백·`rename` 5회 재시도·실패 `.part`/손상 파일 삭제, `stage === 'error'` UI 즉시 반영, 듀얼 인스톨러 SHA-256 분리 매칭.
- **GitHub Actions 릴리스 노트 수정 (`.github/workflows/release.yml`)**: 마크다운 들여쓰기 수정 및 두 설치 파일의 실제 `sha256sum` 해시 자동 삽입.
- `package.json` `3.3.1` SSOT 전 스택 동기화 완료, `npm test` **105/105**(`unit 84 + scriptGenerators 11 + backupHelpers 10`), API **5/5**, C++20 **10/10** 통과. *(Windows 실기기 CDN 다운로드/UAC 최종 확인 권장.)*

---

## [v3.3.0] - 2026-12-27 (네트워크·디스크 유휴 가드 추가 · OS 실시간 I/O 텔레메트리 · Schema v1/프로토콜 v3.0 호환 & 104/104 테스트)

### 🛡️ 1. 네트워크·디스크 유휴 가드 (Web & Desktop 통합)
- **실측 OS I/O 텔레메트리 (`systemStatus.ts`, `system_telemetry.*`, `webview2_rpc_router.cpp`, `useSystemTelemetry.ts`)**: Linux(`/proc/net/dev`, `/proc/diskstats`) 및 Windows(`GetIfTable`, `IOCTL_DISK_PERFORMANCE`) 실측 네트워크·디스크 처리량 수집(미지원/불가 시 생략/`-1.0`, 목업 없음).
- **가드 엔진·타이머·스케줄 연동 (`preShutdownGuards.ts`, `usePreShutdownGuards.ts`, `useWebTimerController.ts`, `useDesktopTimerState.ts`)**: `networkGuardEnabled`(`false`)/`networkThresholdKBps`(`500`, `50..100000`), `diskGuardEnabled`(`false`)/`diskThresholdKBps`(`1024`, `100..500000`) 선택 필드 추가, `formatIoRate`, 한/영 요약, Fail-Open 처리 및 Schema v1/프로토콜 v3.0 하위 호환(`BK-10`).
- **웹·데스크톱 가드 UI (`PreShutdownGuardCard.tsx`)**: 실시간 처리량, 범위 슬라이더, 프리셋(`NET`/`DISK`) 컨트롤을 웹과 데스크톱에 동시 반영.
- `package.json` `3.3.0` SSOT 전 스택 동기화 완료, `npm test` **104/104**(`unit 83 + scriptGenerators 11 + backupHelpers 10`), API **5/5**, C++20 **10/10** 통과.

---

## [v3.2.1] - 2026-12-27 (전수 자아성찰 Deep Audit · 결함 수정 · WebSocket/UTF-16/스케줄러 보안·안정성 보강 & 102/102 테스트)

### 🛡️ 1. 1차·2차 자아성찰(Deep Audit) 결함 수정 & 검증 (`TS-40`)
- **`cpp/apps/network_scheduler_main.cpp`**: `upsert_fleet_host` 커스텀 포트 보존(`rec.port > 0 ? rec.port : 9988`), `dispatch_fleet_batch` `ack_has_rules_count` 추적 및 `kind == "clear"` 시 `rules_count = 0`/`cached_rules_by_ip = "[]"` 항상 갱신.
- **`cpp/apps/power_controller_main.cpp` & `cpp/src/win32_webview2_host.cpp`**: `rkey` 인덱스 의존 제거 + 패스별 중복 순번(`seen_in_pass`/`dup_ord`) 안전 처리, `showRuleNotificationModal30s` `allow_cancel_shutdown` 취소 버튼(`Cancel Action` → `shutdown /a`)·안내 문구 보강 및 `headless_timer_action` 15초 취소 모달 연동.
- **`cpp/src/crypto_v3.cpp` & `cpp/tests/cpp_v3_test.cpp`**: `jsonExtractString` `\uXXXX`/서로게이트 페어 UTF-8 디코딩 및 단독 서로게이트 `U+FFFD` 정규화 + 벡터 테스트 추가.
- **`server/wsUpgrade.ts`**: 분할/연속 RFC 6455 프레임 버퍼링·루프 파싱, 16/64비트 길이 헤더, `MAX_PENDING_BYTES`(1 MB) 상한, 초대형 제어 프레임(`opcode >= 0x08 && len >= 126`) 종료 가드.
- **`useWebSettingsDraft.ts` · `useFleetRosterActions.ts` · `useWebRuntimeSync.ts` · `App.tsx`**: `hostAuthToken` 초안 기준값 `''`, CSV 임포트 커스텀 포트·`is_self`·롤백, `useWebRuntimeSync` 분리(`App.tsx` `614`라인), `TS-19-03`·`TS-23-02`·`TS-40-01` 갱신 및 `scripts/sync_version.py` 기본값 `3.2.1` 정합성 확보.
- `package.json` `3.2.1` SSOT 전 스택 동기화 완료, `APP_RELEASE_DATE = '2026-12-27'`, `npm test` **102/102**(`unit 82 + scriptGenerators 11 + backupHelpers 9`), API **5/5**, C++20 **10/10** 통과.

---

## [v3.2.0] - 2026-12-24 (스마트 사전 종료 가드 · 실측 CPU/프로세스 자동 연기 & 연장 액션 · Backup Schema v1 확장 · 98/98 테스트)

### 🛡️ 1. 스마트 사전 종료 가드 & 자동 연기 안전 자동화 (Web & Desktop 통합)
- **실측 OS 활성 프로세스 텔레메트리 (`systemStatus.ts`, `system_telemetry.cpp`, `webview2_rpc_router.cpp`, `useSystemTelemetry.ts`)**: Windows `CreateToolhelp32Snapshot`/`tasklist`·POSIX `/proc`/`ps` 실측 `activeProcesses` 실시간 수집 및 JSON-RPC/API 연동.
- **사전 종료 가드 엔진 & 설정 (`preShutdownGuards.ts`, `usePreShutdownGuards.ts`, `PreShutdownGuardCard.tsx`, `backupSchema.ts`)**: CPU 임계치(`10..95%`), 보호 앱 칩/실행 목록 선택(최대 24개), 자동 연기(`1..60분`, 최대 `0..10회`), `alarm`/`screenoff` 예외 및 Backup Schema v1 `preShutdownGuards` 호환 확장(`BK-08`).
- **자동 연기 배너 & 실행 가드 (`AutoDeferAlertBanner.tsx`, `FinalWarningOverlay.tsx`, `useWebTimerController.ts`, `useDesktopTimerState.ts`, `useDesktopRulesAndEco.ts`)**: 0초 만료 및 스케줄 규칙 트리거 시 작업 감지 시 자동 연기, 최종 10초 오버레이 가드 안내, `+5m`/`+10m`/`+15m` 연장 · `지금 실행(Run Now)` · `취소` 배너 연동 (`TS-38`).
- `package.json` `3.2.0` SSOT 전 스택 동기화 완료, `npm test` **98/98**(`unit 79 + scriptGenerators 11 + backupHelpers 8`), API **5/5**, C++20 **10/10** 통과.

---

## [v3.1.0] - 2026-12-23 (커스텀 빠른 프리셋 · 주간 스케줄 타임라인/충돌 뷰 · 관제 그룹/태그/지연시간 배지 · 마이크로 인터랙션 · 14차 자아성찰 감사 & 95/95 테스트)

### ✨ 1. 3대 핵심 신규 기능 (Backup Schema v1 & Commercial Protocol v3.0 100% 호환)
- **커스텀 빠른 프리셋 & 라벨 (`quickPresets.ts`, `CustomQuickPresetModal.tsx`, `WebTimerSubToolsPanel.tsx`, `DesktopTimeInputsPanel.tsx`, `CompactControlSections.tsx`)**: 최대 24개 사용자 정의 프리셋 저장·교차 동기화(`power_ctrl_custom_presets_v1`) 및 드롭다운/퀵 칩 바 연동.
- **주간 스케줄 타임라인 & 충돌 뷰 (`scheduleTimeline.ts`, `WeeklyScheduleTimeline.tsx`, `AdvancedScheduler.tsx`, `DesktopSchedulerHistoryTabs.tsx`)**: 웹·데스크톱 `목록 / 타임라인` 토글, 7일 × 24시간 시각 격자, 현재 시각 선, `동시 실행`/`전원 충돌`/`근접 주의(<15m)` 충돌 클러스터 안내.
- **관제 호스트 그룹·태그·지연시간 배지 (`fleetRosterRoutes.ts`, `fleetRosterUtils.ts`, `FleetGroupSummaryStrip.tsx`, `FleetHostMatrix.tsx`)**: `tags` 전 경로 보존(백엔드/CSV `;`/비콘/세션/폴링), `POST /api/fleet/host/meta` 일괄 분류 API, 그룹 요약 스트립·태그 필터 칩·실시간 지연 배지(`<=25ms`/`<=100ms`/`>100ms`).

### 🎨 2. 마이크로 인터랙션 & 14차 자아성찰 오류 수정 (`TS-35`~`TS-37`)
- `src/index.css`: `prefers-reduced-motion` 준수 `.pc-surface-enter`, `.pc-card-lift`, `.pc-status-ping`, `.pc-shimmer-bar` 추가.
- `CustomQuickPresetModal.tsx` 최소 1분 검증(`totalSeconds < 60`), `WeeklyScheduleTimeline.tsx` `nowTime` 메모 안정화 및 동일 분 마커 수평 분산(`staggerPct`), `useFleetRosterActions.ts` 메타 업데이트 실패 롤백, `useLabNetworkFleet.ts` 사라진 그룹/태그 필터 자동 초기화 수정.
- `package.json` `3.1.0` SSOT 전 스택 동기화 완료, `npm test` **95/95**(`unit 77 + scriptGenerators 11 + backupHelpers 7`), API **5/5**, C++20 **10/10** 통과.

---

## [v3.0.1] - 2026-12-22 (UX Polish · 원형 진행 링 · 카테고리 프리셋 · 전수 접근성/자아성찰 감사 · SSOT & 92/92 테스트)

### ✨ 1. 5대 핵심 화면 UX 개선 및 위험 동작 안전 가드 강화
- **웹·데스크톱 메인 타이머 (`WebTimerControlTab.tsx`, `DesktopControlTab.tsx`, `App.tsx`)**:
  - EULA 버튼 `onResetTimer()` 오작동 수정, `add:` 누적 프리셋 연장(`onAddPresetTime`) 및 실행 중 `+5m`/`+10m` 빠른 연장 버튼 추가, `0–99`시간 입력, 오늘/내일 힌트, 완료 예정 시각(`ETA` / `완료 예정 HH:MM:SS`) 표시, 정시 예약 빠른 타깃(`+30m`/`+1h`/`18:00`/`23:00`) 및 `Enter` 키 즉시 시작 지원.
- **컴팩트 플로팅 위젯 (`CompactWidget.tsx`)**:
  - `lightDrawer` 라이트 테마 대비 보정, 즉시 실행 2단계 인라인 확인(4초 자동 해제), `0–99`시간 다이얼러, 실행 중 `+5m`/`+10m`/`+30m` 연장 프리셋, 슬림 바(`minimal_bar`) 일시정지 재개(`handleResumeTimer`) 수정 및 진행 바·ETA 표시 추가.
- **고급 스케줄 규칙 편집기 & 동작 기록 (`AdvancedScheduler.tsx`, `DesktopSchedulerHistoryTabs.tsx`)**:
  - 일회성(`once`) 날짜 선택기, 요약 바, 삭제/파괴적 테스트 2클릭 확인, `Escape` 취소, 검색·상태 필터(`전체/활성/꺼짐`), `모두 켜기/끄기` 일괄 토글 및 데스크톱 동작 기록 검색·클립보드 복사 추가.
- **환경 설정 및 상용 라이선스 모달 (`WebSettingsModal.tsx`, `DesktopSettingsModal.tsx`, `CommercialLicenseModal.tsx`)**:
  - `Escape` 닫기, `role="dialog"`, `Unsaved changes` 배지, 시크릿 표시/숨김 토글, Trial 초기화 2단계 확인, 보안 감사 이벤트 스트림 복사 버튼 및 웹 설정 모달 GitHub 자동 업데이트 제어 연동 추가.
- **50대 관제 타워 (`FleetCommandRail.tsx`, `FleetHostMatrix.tsx`)**:
  - PC 미선택 시 일괄 버튼 비활성화, 파괴적 일괄 제어 확인 배너(5초 자동 해제), ACK 콘솔 `Copy` 버튼 및 호스트 테이블 헤더 `표시된 호스트 전체 선택/해제` 체크박스 실연동.

### 🕒 2. 우측 상단 알람용 시계 · 상단고정 옵션 정리 · Windows 트레이 한글 UTF-8 보정 & 중복 예약 · 셀프 업데이트
- **우측 상단 알람 시계 & 상단고정 옵션 제거 (`TopRightAlarmClock.tsx`, `alarmClockHelpers.ts`, `DesktopSettingsModal.tsx`)**: 위치/표시/글자 크기/투명도/12·24시간제 옵션을 갖춘 우측 상단 알람 시계를 기본 제공하고 데스크톱 설정에서 상단고정 옵션을 제거.
- **Windows 트레이 한글 UTF-8 및 CI 헤드리스 가드 (`cpp/CMakeLists.txt`, `tray_formatter.cpp`, `cpp_v3_test.cpp`)**: MSVC `/utf-8` 인코딩 적용 및 헤드리스 CI DDC/Audio 장치 부재 환경 검증 보강.
- **예약 시간 중복 적용 (`generateUniqueRuleId`, `sortTriggeredRulesNonDestructiveFirst`, `power_controller_main.cpp`)**: 동일 `HH:MM` 시각 중복 규칙 등록·동시 실행 지원(비파괴 알람 우선 실행 및 `중복 시각 N개` 배지 안내).
- **사용자 확인 후 셀프 업데이트 (`updateHelpers.ts`, `GitHubUpdateBanner.tsx`, `self_updater.cpp`)**: 시작 시 자동 확인 토글, 버전 건너뛰기/초기화, PE/SHA-256 검증 후 명시적 사용자 승인으로만 설치·재시작 수행.

### 🧱 3. 구조 정리 · 공용 유틸 분리 · SVG 진행 링/프리셋 · 접근성·자아성찰 감사 & 테스트 확장
- **`src/utils/uxHelpers.ts` · `alarmClockHelpers.ts` · `updateHelpers.ts` · `quickPresets.ts` · `backupHelpers.ts`(`src/utils/backup/*`) · `scriptGenerators.ts`(`src/utils/scripts/*`) · `schedulerRuleHelpers.ts` 정비**, Schema v1 호환 위젯·타이머 설정 백업 확장·타임스탬프(`HHMMSS`) 내보내기 및 미리보기 병합/교체·충돌 요약 배너·원클릭 되돌리기(Undo) 무새로고침 실시간 복원(`useBackupRestoreSync.ts`), `App.tsx`(`WebWorkspaceFrame`/`WebSimulatorOverlay`/`WebCompactWidgetStage`)·`WebTimerControlTab.tsx`·`DesktopControlTab.tsx`·`DesktopAppView.tsx`(`DesktopSecondaryWindows`/`DesktopOverlays`)·`DesktopSettingsTab.tsx`·`CompactWidget.tsx`·`UpdateModal.tsx`·`useDesktopController.ts`(`useDesktopTimerState`/`useDesktopRulesAndEco`)·`useCommercialSecurity.ts`(`useCommercialLicenseState`/`useHostCommandExecutor`)·`useLabNetworkFleet.ts`·`AdvancedScheduler.tsx`·`GitHubUpdateBanner.tsx`·`WebSettingsModal.tsx`·`DesktopSettingsModal.tsx`·`server/lanListeners.ts`(`lanPairingListener`/`lanSessionListener`/`lanBeaconListener`)·`fleetRoutes.ts`(`fleetRulesRoutes`/`fleetRosterRoutes`/`fleetDispatchRoutes`) 모듈 분리, `vite.config.ts` 벤더 청크 분리·`React.lazy` 적용.
- **원형 SVG 카운트다운 진행 링 & 카테고리별 빠른 프리셋 (`CountdownProgressRing.tsx`, `quickPresets.ts`, `QuickPresetCategoryFilter.tsx`)**: 웹·데스크톱 제어 탭과 컴팩트 위젯(`neon_ring` 등)에 부드러운 `stroke-dashoffset` 원형 진행 링 애니메이션을 추가하고, `전체`/`빠른 휴식`/`업무 마무리`/`시스템 관리` 카테고리 필터링을 적용 (`TS-32`, `TS-33`).
- **전 모달·위젯 ARIA 접근성 감사 & 13차 전수 자아성찰(Deep Audit) 오류 수정 (`TS-30`, `TS-31`, `TS-34`)**: 전 모달 `role="dialog"`/`aria-modal`/`aria-labelledby`/`Escape` 닫기 및 탭(`role="tablist"`/`tab` `aria-selected`), 토글(`aria-pressed`), 토스트(`aria-live="polite"`) 접근성 보강; `useCompactWidgetPrefs`·`CompactConfigDrawer` 경계 정제 및 `Number.isFinite` 가드, `useDesktopTimerState` 대기 시간 입력 즉시 동기화, `server.ts` `CUSTOM_PORT`(`1..65535`) 범위 검증, `scripts/sync_version.py`의 C++ `self_updater`·배치/패키징 스크립트·`.github/workflows/release.yml`까지 `v3.0.1` SSOT 자동 동기화 확대.
- **단위·통합·C++20 검증 확대**: `npm test` **92/92** 통과(`tests/unit.test.ts` `TS-01`~`TS-34` **74/74**, `tests/scriptGenerators.test.ts` `SG-01`~`SG-11` **11/11**, `tests/backupHelpers.test.ts` `BK-01`~`BK-07` **7/7**), `5/5` API 통합 테스트 및 C++20 `-Wall -Wextra -Werror` **10/10** 스위트 전 항목 통과.

---

## [v3.0.0] - 2026-12-16 (Commercial Release · C++20 Win32 + WebView2 전면 전환 · v3.0 암호화 프로토콜 · 시스템 트레이 & VC 런타임 독립형 정적 링크)

### 🔧 0-3. 미적용·미연결 기능 전수 복구 (Native 12종 DLL 전량 연동 · 유휴 잠금 · 스마트 절전 · 데스크톱 UI 패리티) (2026-12-16)
- **`NativeHardwareSuite` 12대 순수 창작 DLL 전량 로드 및 하드웨어 제어 브리지 완비 (`win32_webview2_host.hpp`, `win32_webview2_host.cpp`)**:
  - 기존 4종만 로드되던 `NativeHardwareSuite::loadAvailableDlls()`를 12대 전체 DLL 멱등 로드·해제로 확장.
  - 전원 전환 전 `preShutdownSync()` (`DiskFlushNative.dll`)·`NativeFadeMasterVolume` (`AudioDimmerNative.dll`) 호출 연계 및 `get_system_idle_ms` (`LowLevelInputIdleNative.dll`), `set_display_brightness` (`DisplayDdcNative.dll`), `set_system_mute` (`AudioDimmerNative.dll`) WebView2 JSON-RPC 브리지 완비.
- **원격 명령 이벤트 푸시 & 백그라운드 유휴 잠금/스마트 절전/데스크톱 모달 패리티 복구 (`power_controller_main.cpp`, `DesktopAppView.tsx`, `App.tsx`)**:
  - `remote_command` 이벤트 푸시 및 프론트엔드 `remote_command`·`rule_triggered` 실시간 로그/토스트/사운드 처리 복구.
  - `get_system_idle_ms` 기반 네이티브 유휴 자동 잠금, 배터리 `<=20%` 스마트 절전(`ECO` 표시·디밍·DDC 밝기 제어), `OS 음소거`, 관제 앱 상단 명시적 `설정(Settings)` 버튼, 데스크톱 `StartupTodayTasksModal` 및 `<=15%` 저배터리 지속 경고 토스트 복구.

### 🛡️ 0-2. 12차 전수 자아성찰(Deep Audit) · 동시 큐 플러시 · 다중 어댑터 재할당 · 패키징/문서 정합화 (2026-12-16)
- **다중 어댑터 UDP `9985` 버퍼 재할당 & 동시 큐 플러시 경합 해소 (`net_v3_transport.cpp`, `network_scheduler_main.cpp`)**:
  - `NetV3Transport::isLocalTargetMatch()`에 `GetAdaptersAddresses` `ERROR_BUFFER_OVERFLOW` 재시도를 추가하여 가상 어댑터 다수 PC에서도 실 LAN UDP `9985` 수신 정합성 확보.
  - `flushPendingQueueForHost()`를 전역 드롭 플래그(`flush_busy`)에서 `std::mutex flush_mtx` 직렬화 및 종료 시 상태 복원 방식으로 전환해 동시 접속 PC의 대기 명령 누락 방지.
- **시작 트레이 레지스트리 동기화 · DLL 임시 산출물 격리 & 문서 경로 통일 (`power_controller_main.cpp`, `network_scheduler_main.cpp`, `scripts/build_packages.py`, `docs/*`)**:
  - `save_agent_prefs`에서 `boot_to_tray` 변경 시 기존 Windows `Run` 레지스트리 `--tray` 인자를 즉시 재동기화하고, MSVC 12종 DLL 빌드 중간 파일(`/Fo:`, `/IMPLIB:`)을 임시 폴더에 격리·정리 및 `vswhere` `vcvars64.bat` 폴백 추가.
  - 전체 기술 문서 내 동일 PC 공유 경로를 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat`로 일괄 통일.

### 🛡️ 0-1. 11차 전수 자아성찰(Deep Audit) · 트레이 확인창/OS 로케일·POSIX 경로 격리 & SSOT 정합화 (2026-12-13)
- **Win32 트레이 숨김 상태 즉시 종료/재시작 확인창 최상위 포커스 & 창 클래스 역할 분리 (`cpp/src/win32_webview2_host.cpp`)**:
  - 메인 창이 트레이로 숨겨진(`SW_HIDE`, `IsWindowVisible(hwnd) == FALSE`) 상태에서 트레이 우클릭 메뉴 `[즉시 PC 종료]` / `[즉시 PC 재시작]` 선택 시 `MessageBoxW`가 숨긴 창에 묶여 가려지지 않도록 `IsWindowVisible(hwnd)` 판정 기반 소유자(`nullptr`) 및 `MB_SETFOREGROUND | MB_TOPMOST` 적용.
  - `runDesktopAppLoop()` 윈도우 클래스명(`lpszClassName`)을 `PowerControllerV3HybridWnd`와 `PowerNetworkSchedulerV3HybridWnd`로 분리.
- **트레이 풍선 알림 OS UI 언어 자동 감지 (`cpp/apps/power_controller_main.cpp`)**:
  - `lang_pref`가 비어 있을 때 한국어로 고정되던 분기를 `resolveTrayKoreanLang()`으로 교체해 Windows OS UI 언어(`GetUserDefaultUILanguage()`)에 맞춰 자동 번역 출력.
- **POSIX 데이터 경로 격리, 단위 테스트 임시 `.lic` 정리, SSOT & `.gitignore` 정합화**:
  - `Win32WebView2Host::writableDataPath()`의 POSIX 경로가 CWD에 파일을 남기지 않고 `$POWERCONTROLLER_SUITE_DATA_DIR` / `$HOME/.local/share` / `temp_directory_path`를 사용하도록 수정하고 `cpp_v3_test.cpp` 내 `.lic` 테스트 파일을 임시 경로에 격리·정리.
  - `push_to_github.ps1` 폴백 `2.9.2` ➔ `3.0.0` 수정 및 `scripts/sync_version.py` 자동 동기화 대상 추가, `.gitignore`에 `.data/`, `build_cpp/`, `*.lic` 반영.

### 🖥️ 0. Win32 시스템 트레이 기능 완비 · VC 런타임 독립 정적 링크(`/MT`·`-static`) · 9·10차 전수 감사 (2026-12-12)
- **네이티브 시스템 트레이 메뉴 & 역할별 상태 동기화**:
  - `PowerController.exe` 및 `PowerNetworkScheduler.exe`에 역할 분리(`ctx.role`)가 적용된 다국어(`ko`/`en`) 지원 Win32 네이티브 시스템 트레이 메뉴, 빠른 예약 종료·재시작 서브메뉴(1분~1시간), 일시정지/재개/취소, 즉시 잠금/절전/종료/재시작, 창 열기, 트레이 최소화 탑재(`cpp/tests/cpp_v3_test.cpp` `testTrayStateAndHostControls` 검증 완료).
  - 실시간 상태 툴팁 (`NIM_MODIFY`) 및 네이티브 풍선 알림(`NIF_INFO` + `show_tray_notification` RPC) 연동, KB135788 팝업 메뉴 포커스 소실 버그 해결 (`PostMessageW(hwnd, WM_NULL, 0, 0)`), `IsIconic` 최소화 판정/최대화 유지 복원, `WM_CLOSE` 트레이 무음 은닉 및 헤더 `"트레이 / Tray"` 버튼 지원.
  - `PowerNetworkScheduler.exe`에도 `SchedulerPrefs`(`scheduler_prefs_v3.json`) 기반 트레이 시작/최소화/항상 위/언어 설정 영속화 및 온라인 호스트·활성 세션 수 실시간 트레이 동기화(`syncSchedulerTray`) 적용.
- **백그라운드 드리프트 없는 벽시계 카운트다운 & 복원 재동기화**:
  - React 프론트엔드(`targetEndMsRef`) 및 C++ 백그라운드 스레드(`timer_deadline_utc`)에 벽시계 기준 카운트다운을 적용하여 트레이 최소화 상태에서도 정확한 잔여 시간 유지 및 완료 시 백그라운드 전원 제어 집행(`+10분`/프리셋/원격 제어 시 즉시 동기화).
  - 창 복원 시 `visibilitychange` 이벤트로 최신 호스트 상태·일시정지 여부·전원 모드를 즉시 재수화(`query_host_status`).
- **VC 런타임 종속성 제거 (`/MT` · `-static`), CI 세션 테스트 안정화 & 패키징 게이트 강화**:
  - `cpp/CMakeLists.txt` MSVC 정적 링크(`MultiThreaded` / `/MT`)와 `scripts/build_packages.py`의 네이티브 DLL·MinGW 폴백 정적 링크(`/MT`, `-static -static-libgcc -static-libstdc++`)를 일관 적용해 `VCRUNTIME140.dll`/`MSVCP140.dll` 없는 클린 Windows PC에서도 무설치 단독 실행 지원.
  - TCP `9989` 세션 핸드셰이크 수신 시 후속 프레임 유실 방지(`recvUntilCloseOrNewline` 잔여 버퍼 이월) 및 `cpp_v3_test` `rx_mu` 슬립 경합 제거로 Windows CI 검증 안정성 확보, 실배포 패키징 시 `--allow-stubs` 없이는 스텁 파일 생성을 차단.

### 🚀 1. Client & Network Scheduler 양측 C++20 Win32 + Microsoft Edge WebView2 하이브리드 전면 전환
- **독립 C++20 네이티브 스위트 신설 (`/cpp/`)**:
  - `PowerController.exe` (`cpp/apps/power_controller_main.cpp`) 및 `PowerNetworkScheduler.exe` (`cpp/apps/network_scheduler_main.cpp`) 모두 Python/Tkinter 런타임 의존성 없는 **네이티브 C++20 + Win32 + Microsoft Edge WebView2 하이브리드 아키텍처**로 재구축.
  - 기존 12종 순수 창작 C/C++ DLL(`PowerCoreNative.dll`, `FirewallNative.dll`, `SysPowerHook.dll`, `PowerExecNative.dll` 등) 동적 로드(`NativeHardwareSuite`) 및 Win32 네이티브 시스템 트레이·**30초 자동 닫힘 규칙 알림 모달(`showRuleNotificationModal30s`)** 탑재.
  - CMake 기반 Windows x64 빌드 파이프라인 (`cpp/CMakeLists.txt`, `build_cpp.bat`, `scripts/build_packages.py`) 및 C++20 단위/루프백 소켓 검증 스위트 (`cpp/tests/cpp_v3_test.cpp`) 구축.

### 🔑 2. 상용 HWID 바인딩 라이선스 인증 및 대수(Seat Quota) 제한 엔진 (`LicenseEngine`)
- **Tier 체계 및 좌석 수 제한**:
  - **TRIAL**: 최대 **5대** PC 제어 제한 (평가판)
  - **PRO**: 최대 **50대** PC 제어 허용 (표준 컴퓨터실/기업용)
  - **ENTERPRISE**: **무제한** PC 제어 허용 (`PERPETUAL` / 커스텀 만료)
- **오프라인 암호화 서명 키 (`PCR3-...`)**: 장치 하드웨어 지문(`PC30-XXXX-XXXX-XXXX`, Windows `MachineGuid` + 볼륨 시리얼 + 물리 MAC SHA-256) 바인딩 및 HMAC-SHA256 24자리 서명 검증으로 키 위조·무단 복제 방지.
- **프론트엔드·백엔드 동시 쿼터 차단**: `LabNetworkFleetPanel` 병렬 제어 및 순차 WOL 실행 시 허용 대수 초과 시 즉시 차단하고 상용 라이선스 센터(`CommercialLicenseModal`)로 안내.

### 🔐 3. Commercial v3.0 암호화 통신 규약 & 엄격 리플레이 방어 (`proto_ver: "3.0"`)
- **레거시 v2.9.x 비호환 및 강제 업그레이드**: `proto_ver == "3.0"` 이외의 모든 레거시 평문/구버전 패킷 즉시 거부 (`UnsupportedProtocolVersion`).
- **필수 HMAC-SHA256 & 인증 암호화 (`CryptoV3`)**: `[16B Random Salt][32B HMAC-SHA256 Tag][Keystream Ciphertext]` 봉투 직렬화 및 `CanonicalSigningString` HMAC 서명 상수시간(`constantTimeEquals`) 검증.
- **Anti-Replay 이중 방어 (`ReplayGuard`)**: UTC `±60s` 타임스탬프 허용 윈도우 + `120s` TTL / `8192`-슬롯 `msg_id` 논스 캐시로 재전송·캡처 패킷 리플레이 공격 100% 차단.

### 🛠️ 4. 전수 자아성찰(Deep Audit) 3차 결함 수정 및 UAC/LAN/CI 하드닝
- **`Program Files` UAC `E_ACCESSDENIED` 원천 해소 (`Win32WebView2Host::writableDataPath`)**: `WebView2Cache`, `.lic` 라이선스 파일, `power_scheduler_rules.json`, `fleet_roster_v3.json`을 `%LOCALAPPDATA%\PowerController\`로 안전 격리 저장하고 `executableDirectory()` 기준 DLL/UI 탐색으로 시작 프로그램 기동 CWD 불일치 해소.
- **WebView2 COM 수명·가시성·런타임 미설치 폴백 보강**: 비동기 환경 생성 중 창 파괴 가드(`window_destroyed`), `put_IsVisible(TRUE)`, 런타임 미설치 시 Win32 대체 상태 창(`WM_WEBVIEW2_FALLBACK`) 표시.
- **실LAN UDP 9985 다중 NIC 매칭 & 파서·소켓 하드닝**: `NetV3Transport` 기본 바인딩 `"auto"` 전환 및 OS 인터페이스 IPv4 동적 열거 매칭(`isLocalTargetMatch`), `sendWolMagicPacket` `inet_pton` 실패 반환, Windows `shutdown(SD_BOTH)`, `jsonExtractBool` 토큰 경계 검사, `validateLicenseKey` 좌석 숫자 전용 검증 추가.
- **UI ↔ C++ 런타임 RPC 완성 & CI WebView2 SDK 프로비저닝**: `App.tsx` `reset_to_trial` / `simulate_replay_test` 브리지 연결, `.github/workflows/release.yml`에 `Microsoft.Web.WebView2` NuGet SDK 자동 설치 단계 추가 및 전체 `v3.0.0` SSOT 동기화 완료.
- **설치 직후 실행 오류(`CreateProcess 실패; 코드 2`) & MSVC/한글 경로/패키징 검증 보강**: Windows MSVC `std::max`/`std::min` 매크로 충돌(`NOMINMAX` 누락) 및 `PowerController.iss` `skipifsourcedoesntexist`로 인한 누락 가능성 원천 제거, `Win32WebView2Host`/`LicenseEngine`/앱 로스터·규칙 파일 한글 경로 UTF-8→Wide(`MultiByteToWideChar`) 전환, `vite.config.ts` 상대 `base: './'` 적용 및 `build_packages.py`·`release.yml` 필수 산출물 검증 게이트 적용.
- **사용자 확인 기반 C++20 셀프 업데이트 파이프라인(`SelfUpdater`) 도입**: `check_for_updates` / `perform_self_update` RPC 및 `--check-update` / Win32 폴백 확인 창으로 사용자 명시 승인(`user_confirmed`) 후 GitHub HTTPS 공식 바이너리를 `%LOCALAPPDATA%\<AppName>\updates\`에 다운로드하고, PE `MZ` 헤더·SHA-256 무결성 검증 뒤 `ShellExecuteExW`로 `/SILENT /relaunch=1` 설치·자동 재시작 수행.
- **메인앱 · 네트워크 관리용앱 2종 완전 분리 빌드 & 전용 UI 직결 진입**:
  - `PowerController_Setup_v3.0.0.exe` (`AppId {5A8C9B23-...}`, `%ProgramFiles%\PowerController`, `powercontroller.local`) 및 `PowerNetworkScheduler_Setup_v3.0.0.exe` (`AppId {8E4D2A19-...}`, `%ProgramFiles%\PowerNetworkScheduler`, `powernetworkscheduler.local`) 2종 독립 Inno Setup 6 패키지로 분리 빌드.
  - `PowerNetworkScheduler.exe` 실행 시 시뮬레이터 전환 바 없이 **50대 네트워크 통합 관제 전용 화면**으로 즉시 진입하며, 각 앱은 자신의 `asset_prefix`(`PowerController_Setup_` vs `PowerNetworkScheduler_Setup_`)에 해당하는 GitHub Release 인스톨러만 검증·셀프 업데이트(`scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `.github/workflows/release.yml`).

### 🔒 5. 4차 전수 자아성찰(Deep Audit) · UX 분리 개편 · 보안 하드닝 & SSOT 문서 현행화 (2026-12-07)
- **일반 사용자용 `PowerController` 베이지 기본 유틸리티 UX & 실구동 50대 `PowerNetworkScheduler` 전환**:
  - `PowerController` 기본 창 크기 `860×630` 및 최초 시작 테마 `beige` 적용, 네트워크/관리/라이선스 UI 및 이모지·장식 배지 전면 제거, 4탭 표준 유틸리티 구성 정착.
  - `PowerNetworkScheduler` 좌측 50대 좌석맵/목록 + 우측 고정 제어 패널 2단 분할 및 가짜 지연·모의 응답 제거(C++20 / Express 실제 LAN 통신·호스트 상태 연동).
  - 헤더 로고(`PowerController.png`) 누락/깨짐 방지를 위한 `naturalWidth === 0` 폴백·`public/` 리소스 정규화·`build_packages.py` 양측 `dist/` 스테이징 추가.
- **시크릿·라이선스·SSRF·RPC 보안 하드닝 & 패키지 업그레이드**:
  - 하드코딩된 공용 시크릿·마스터 키 기본값 전면 제거 및 OS CSPRNG 32바이트 시크릿 자동 생성·영구 저장(`site_secret.dat`, `.data/fleet_security_v3.json`).
  - `PCR3` 상용 라이선스 서명 비밀키·발급/검증을 C++20 `LicenseEngine` RPC 및 Express 서버(`/api/license/verify`, `/api/license/demo-key`)로 이전.
  - Express `/api/fleet/*` 및 C++20 `NetV3Transport`에 LAN 전용 IPv4 SSRF 가드(`isAllowedLanIpv4`) 적용, WebView2 RPC 신뢰되지 않은 시크릿 덮어쓰기 제거 및 `htmlEscapeText()` 적용.
  - `vite@^6.4.6`, `express@^4.22.3`, `@tailwindcss/vite@^4.3.5` 업그레이드 및 소속사 `(주)청운정보시스템`·`v3.0.0` SSOT 전체 문서 동기화 완료.

### ⚙️ 6. 5차 전수 감사 · 가짜/모의 데이터 전면 제거 및 실측 OS·네트워크 연동 완결 (2026-12-08)
- **로고 깨짐 및 가짜 `88%` 배터리 배지·차트 완전 제거**: 모든 UI 헤더/위젯에 `<PowerControllerLogo />` 인라인 SVG를 적용하고, 배터리 하드웨어가 없는 데스크톱 PC에서는 가짜 배터리 잔량이나 합성 이력 데이터를 생성하지 않도록 `server.ts`·`BatteryHistoryChart.tsx`·`win32_webview2_host.cpp` 개선.
- **`PowerController` Windows 레지스트리·파일 영속화 & 실전원 실행 연동**: 가짜 기본 4종 규칙/로그를 제거하고 `get_rules`/`save_rules`/`get_agent_prefs`/`save_agent_prefs`/`sync_timer_state`/`set_auto_start`/`set_always_on_top`/`lock_workstation`/`native_power_action`/`window_action` C++20 JSON-RPC 전수 연결.
- **`PowerNetworkScheduler` 실측 보안·비콘·프로필 직렬 전송**: 평문 시크릿 반환 차단 및 SHA-256 지문(`get_site_secret_status`)·실시간 `127.0.0.1:9988` HMAC 검증 적용, UDP 9986 비콘 상태(`beacon_active`) 실측 보고 및 교시 프로필 `rules` 배열 TCP 9988 직렬 배포 구현.

### 🔗 7. 동일 PC 자동 연동 · LAN 자동 탐지(P-256 ECDH + SAS) · TCP `9989` 상시 세션 & 실시간 원격 동기화 (2026-12-09)
- **동일 PC 자동 연동 & 원격 P-256 ECDH + 4자리 SAS 승인 페어링**: 동일 Windows 호스트에서는 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat`를 통해 자동 연동되며, 원격 PC는 관제 타워의 **[LAN 자동 탐지]** 후 클라이언트 **[환경 설정]** 탭에서 4자리 SAS 확인 코드 승인만으로 안전하게 키를 교환(`disconnect_pairing` 시 시크릿 즉시 회전)합니다.
- **상시 양방향 TCP `9989` 세션 & `/ws/fleet` 실시간 이벤트 허브**: C++20 `startSessionServer`/`startSessionClient`(TCP `9989`), `subscribeCppHostEvents`, Express RFC 6455 `/ws/fleet` WebSocket(CSWSH 가드 포함)을 통합해 실시간 상태·타이머·규칙·대기 큐 변경을 즉시 반영합니다.
- **오프라인 대기 명령 큐, 원격 규칙 조회·동기화 & 실시간 타이머 제어**: 오프라인 PC로 보낸 제어/규칙/타이머 명령은 TTL 큐에 보존되었다가 부팅·재접속 시 자동 전달되며, 관제 타워에서 클라이언트 PC의 스케줄 규칙 조회·편집 동기화 및 실행 중인 타이머의 원격 일시정지/재개/취소를 실시간 수행할 수 있습니다.

### 🛡️ 8. 전수 자아성찰(Deep Audit) 6차 런타임·세션·동기화 결함 수정 & SSOT v3.0.0 문서 완결 (2026-12-10)
- **DHCP IP 변경 대응 오프라인 대기 큐 HWID 매칭 보강 (`network_scheduler_main.cpp`, `server.ts`)**: 오프라인 PC가 재부팅 중 DHCP로 IP가 변경되더라도 `flushPendingQueueForHost`·UDP `9986` 비콘·`/api/fleet/poll`이 IP뿐 아니라 `hwid` 기준으로 대기 명령을 자동 전달하고 호스트 상태를 정밀 갱신하도록 수정.
- **`--headless` CLI 타이머 집행 및 페어링 UI 상태 보강 (`power_controller_main.cpp`)**: `--headless` 모드에서도 `scheduler_thread`가 1초 주기로 `remaining_seconds`를 감소시켜 `0`초 도달 시 `active_mode`(`force_close` 포함)를 실제 실행하고 연결 세션에 전파하며, `buildPairingStateJson`의 `pending_request.active` 플래그 누락 수정.
- **원격 규칙 동기화(`days_csv` / `force_close`) & 실시간 ACK 전파 완성 (`network_scheduler_main.cpp`, `server.ts`, `DesktopAppView.tsx`)**: `sync_device_rules` 및 `/api/fleet/rules/sync`가 `days_csv`·`force_close` 옵션과 빈 `replace("[]")`/`delete` 캐시 정리를 누락 없이 반영하도록 수정하고, `/api/fleet/scan`·`/api/fleet/poll`·`/api/fleet/security`의 `timerPaused`/`paired`/`samePcLinked`/`sessionConnected` 동기화 누락 교정.
- **SSOT 버전 스크립트 보존 및 방화벽·릴리스 동기화 (`native/firewall_native.cpp`, `build_all_platforms.bat`, `sync_version.py`, `release.yml`, `docs/*`)**: `FirewallNative` 기본 버전 `L"3.0.0"` 승격, 배치 스크립트 동적 루프 변수(`%%i`) 보존, TCP `9989` 릴리스 노트 및 `/docs/` 20종·`README.md`·`walkthrough.md` 전면 현행화 완료.

### 🔍 9. 전수 자아성찰(Deep Audit) 7차 동시 실행 포트 충돌 · 세션 무효화 · 실데이터 · WebSocket 제어 프레임 완성 (2026-12-10)
- **동일 PC 페어링 포트 충돌 해소 (`TCP 9990` 전용 분리 & 방화벽 통합)**: `PowerNetworkScheduler.exe` 및 `server.ts`의 P-256 ECDH 페어링 리스너를 전용 `TCP 9990`으로 분리해 동일 PC의 `PowerController.exe`(`TCP 9988`)와 동시 기동·페어링이 가능하도록 개선하고, `FirewallNative`·`win32_webview2_host.cpp`·`PowerNetworkScheduler.iss`·`Register_Firewall_Rules.bat`·`scriptGenerators.ts`에 `TCP 9989/9990` 규칙 반영.
- **시크릿 회전/연결 해제 시 활성 세션 즉시 차단 (`disconnectAllSessions`)**: `NetV3Transport::disconnectAllSessions()` 신설 및 `set_site_secret`·`updateRuntimeSiteSecret` 연동으로 키 회전 시 기존 TCP `9989` 세션 소켓을 즉시 닫고 상태를 초기화하도록 강화.
- **네이티브/서버 심층 엔진 보강 (`crypto_v3`, `self_updater`, `network_scheduler_main`, `power_controller_main`, `server.ts`)**: 깊이 인식(`obj_depth == 1`) JSON 키 탐색기 적용, `SelfUpdater` UTF-8 멀티바이트 경계 클리핑 적용, `stale_reaper_thread` 및 5초 주기 25초 무응답 오프라인 리퍼 추가, `discover_lan_agents`·`/api/fleet/discover` UDP `lan_discover_ack` 수신 및 `app_role` 구분, `migrateHostByHwid` DHCP IP 이관·대기 큐 오프라인 상태 정정 및 `/ws/fleet` RFC 6455 Ping/Pong·Close 에코 구현.
- **프론트엔드 가짜 기본값 제거 및 상태 동기화 (`AdvancedScheduler`, `FavoritesManager`, `DesktopAppView`, `LabNetworkFleetPanel`)**: 첫 로드 가짜 기본 스케줄·즐겨찾기 주입 제거, 일회성(`once`) 스케줄 날짜(`YYYY-MM-DD`) 매칭 및 불변 갱신 전환, `DesktopAppView` `currentLangRef`/`currentSoundThemeRef` 기반 이벤트 로그/요일 디코딩 최신화, `hibernate` 전원 오프라인 반영.

### 🛠️ 10. 전수 자아성찰(Deep Audit) 8차 C++20 Release 빌드 안정화 · 스레드/소켓 안전성 · 전원 취소/HWID/방화벽 정합화 (2026-12-11)
- **MSVC Release(`-DNDEBUG`) `cpp_v3_test.exe` `__fastfail(0xC0000409)` 크래시 수정 (`cpp_v3_test.cpp`)**: `<cassert>` `assert(...)`가 Release 빌드에서 소거되어 부수효과가 생략되던 문제를 `PC_REQUIRE(cond)` 상시 검증 매크로로 교체하고 취소 회귀 테스트 추가.
- **소켓·워커 스레드 수명 & 이중 닫힘 방지 (`net_v3_transport.hpp/.cpp`)**: `WorkerGuard` 워커 드레인, 리스너 소켓 값 캡처, `send_mutex` 하 소켓 1회 정리 적용.
- **HWID MAC 열거 버퍼 재할당 & 전원 취소·DHCP 세션 정합 (`license_engine.cpp`, `win32_webview2_host.cpp`, `power_controller_main.cpp`, `network_scheduler_main.cpp`, `server.ts`)**: `GetAdaptersAddresses` 오버플로 재할당, `"cancel"` 전원 취소 실동작 연결, `rules_list`/세션 종료 HWID 폴백 매칭 보강.
- **스크립트·UI·인스톨러·방화벽·SSOT 보완 (`scriptGenerators.ts`, `FavoritesManager.tsx`, `PowerNetworkScheduler.iss`, `native_bridge.py`, `sync_version.py`, `release.yml`)**: Python f-string 포맷 수정, 즐겨찾기 입력 클램핑, `TCP 9989/9990` 방화벽 규칙 및 `v3.0.0` SSOT 동기화.

---

## [v2.9.2] - 2026-11-26 (50대 컴퓨터실 통합 관제, 12대 순수 창작 DLL, 표준 6단계 설치 & 2차 전수 감사 픽스)

### 🖥️ 1. 50대 컴퓨터실 통합 원격 제어 타워 (`PowerNetworkScheduler`) & 개별 디바이스 제어판 (`DeviceController`)
- **50대 컴퓨터실 병렬 관제 엔진 & 재시도(`ThreadPoolExecutor` / Bounded Worker)**: `network_scheduler.py`에 최대 24스레드 병렬 TCP/UDP 배치 디스패처, 실시간 진행률 바(`Done / Total · OK · Fail`), 및 실패 PC 원클릭 재시도(`Retry Failed`) 탑재.
- **좌석 배치 그리드 뷰(`5/8/10`열) ↔ 정렬 가능한 상세 목록 뷰**: 웹 대시보드(`Lab Fleet 50` 탭), 데스크톱 네이티브 뷰(`PowerNetworkScheduler.exe`), 독립형 Python 앱 모두에서 단일 로스터 상태 기반 2종 뷰 즉시 전환 및 그룹·상태·키워드 필터 제공.
- **IP 대역 스캐너 · RFC-4180 CSV 좌석 일괄 등록 · 교시별 프로필 & 순차 WOL**: `start_ip–end_ip` IPv4 범위 자동 좌석 배정, `seat_no,ip,mac,hostname,group,row,col,memo` CSV 가져오기/내보내기, 일과·교시별 다중 규칙 번들 일괄 배포, 스위치 과부하 방지 `100ms~1000ms` 순차 WOL 기상 및 15초 실시간 생존·타이머 폴링 지원.
- **독립형 전송기 OS 언어 자동 감지(KO/EN) & `main.py` 원격 응답 확장**: Windows/Linux OS 로케일 자동 감지 + 상단 `KO | EN | Auto` 실시간 전환 및 `network_pc_groups.json` 저장, `main.py` 원격 즉시 제어(`sleep`/`screenoff`/`lock`/`alarm`) + 실시간 타이머 폴링 응답(`query_status`) 확장.
- **개별 PC 즉시 원격 제어 패널**: 웹 사이드바/뷰 및 데스크톱 네이티브 뷰(`DeviceController.exe`)에서 등록된 50대 PC별로 **종료(Shutdown), 재시작(Restart), 절전(Sleep), 화면끔(Screen Off), 비상 알람(Alarm)**을 개별 또는 다중 선택하여 즉시 송출.

### 🌐 2. 브라우저/OS 기본 언어 자동 감지 & 동적 다국어 스크립트 생성
- **자동 감지 및 수동 토글 공존 (`src/utils/i18n.ts`)**: 최초 방문 시 `navigator.language` 기반 한국어/영어(`KO`/`EN`) 자동 감지(`auto`), 수동 전환(`manual`) 및 `Auto Reset` 복원 기능 지원.
- **UI & 생성 스크립트 전 영역 실시간 다국어 연동**: 웹 대시보드, 데스크톱 네이티브 뷰뿐만 아니라 `scriptGenerators.ts`에서 생성되는 **Python 제어기 및 Inno Setup 스크립트의 주석과 UI 레이블까지 동적 다국어 갱신**.

### 🎨 3. 4대 테마(다크, 그레이, 화이트, 베이지) 완벽 연동 및 컴팩트 위젯 고대비 개편
- **전체 컴포넌트 테마 동기화**: `DesktopAppView`, `CompactWidget`, `AdvancedScheduler`, `CommandCopier`, `FavoritesManager`, `StartupTodayTasksModal`, `SmartAdvisorModal` 전반에 화이트(`white`) 및 베이지(`beige`) 테마 정밀 매핑.
- **고대비 시인성 극대화**: 밝은 테마 환경에서 하드코딩된 어두운 카드/텍스트(`bg-[#18181b]`, `text-slate-200` 등)가 묻히거나 반전되는 문제를 전면 교정하고 고대비 텍스트 컬러(`text-[#0f172a]`, `text-[#2c2217]`) 및 패널/입력창 토큰 적용.
- **`CompactWidget` 슬림 바(`minimal_bar`) 설정 드로어 복구**: 슬림 바 위젯에서도 설정 버튼 클릭 시 플로팅 설정 드로어가 정상 렌더링되도록 수정하고 `App.tsx`의 위젯 디자인 식별자(`cyber_hud`, `minimal_bar`, `retro_led`, `clean_card`) 및 레거시 마이그레이션 일원화.

### 🐛 4. 전 영역 자아성찰(Deep Audit) 1·2차 버그 수정 및 안정화
- **타이머 카운트다운·스레드 안전성·리소스 누수 교정**: `App.tsx`와 `DesktopAppView.tsx`의 카운트다운 완료·경고음 호출 분리, `App.tsx` `navigator.getBattery()` `levelchange`/`chargingchange` 리스너 참조 동일성 보장으로 해제 누수 제거, `network_scheduler.py` 백그라운드 스레드 공유 딕셔너리 갱신의 Tkinter `root.after(0, ...)` 마샬링 및 0초 도달 시 `timer_running=False` 전환, `LabNetworkFleetPanel.tsx` RFC-4180 CSV 파서/IPv4 검증 및 오프라인 대상 우선 WOL 정렬 적용.
- **iFrame 안전 UX & UI 다듬기**: 웹 뷰의 네이티브 `confirm()` 호출 제거 및 인앱 토스트 교체, `FavoritesManager` 6모드 그리드 2행 고아 버튼 정렬(`grid-cols-3 sm:grid-cols-6`), `BatteryHistoryChart` 및 `StartupTodayTasksModal` 누락 다국어 문구 현지화.
- **버전 동기화(`sync_version.py`) 및 빌드·릴리즈 스크립트 SSOT 일원화**: `main.py`의 `GITHUB_REPO_OWNER`를 `AhBiYout-all`로 수정, `scripts/build_packages.py` 및 `scripts/clean_github_release_assets.py`가 `ROOT_DIR/package.json`을 읽도록 수정(미존재 `apply_shared_schedules.py` 참조 제거), `build.bat`이 `package.json` SSOT를 최우선 참조하도록 개선.

### 📦 5. Inno Setup 6 표준 설치 흐름 · 프로그램 추가/제거 정식 등록 · 방화벽 무음 등록
- **표준 설치 진행 순서 구현 (`PowerController.iss` & `scriptGenerators.ts`)**: `기존 실행 중인 앱 강제 종료` → `기존 설치 감지 시 삭제(클린 설치)/덮어쓰기 질의` → `라이선스 선언(KO/EN)` → `설치(Unpacked Multi-File)` → `완료 화면(wpFinished) 바탕화면 바로가기 체크` → `앱 바로 실행` 순서로 정밀 구성.
- **Windows 프로그램 추가/제거 정식 등록 & 레거시 키 정리**: `Uninstallable=yes`, `CreateUninstallRegKey=yes`, `UninstallDisplayName`, `UninstallDisplayIcon`, `UninstallFilesDir` 명시 및 레거시 Python 설치 키 중복 정리.
- **Windows Defender Firewall 사전 무음 등록**: 메인(`PowerController.exe`), 커맨더(`PowerNetworkScheduler.exe`), 전용 포트(TCP 9988, UDP 9985, UDP 9986) 및 버전 표기 명칭(`PowerController v2.9.2`) 동시 등록 및 제거 시 자동 정리.

### ⚙️ 6. 12대 순수 창작 네이티브 DLL 고도화 · 전수 감사 패치 · `PowerExecNative.dll` 신설
- **신규 12번째 순수 창작 DLL `PowerExecNative.dll` (`native/power_exec_native.c`)**: `SE_SHUTDOWN_NAME` 토큰 특권 획득 후 `InitiateSystemShutdownExW` / `ExitWindowsEx` 및 정식 C ABI `SetSuspendState` 직결 호출로 `shutdown.exe` / `rundll32` 없이 시스템 종료·재시작·절전·최대 절전·로그아웃 수행 및 `DiskFlushNative` 사전 디스크/레지스트리 플러시 연계.
- **기존 11대 DLL 1·2차 전수 감사 결함 패치**: `AudioDimmerNative`/`FirewallNative` 손상된 COM GUID 공식 SDK 값 복원 및 RAII 전환, `PowerCoreNative` `lpvReserved == NULL` 디태치 가드, `SysPowerHook` 스레드 핸들 정리, `ScheduleCrypto` Base64 테이블·엄격 패딩 검증·`RtlGenRandom`·상수 시간 HMAC 수정, `CommanderTcpDispatcherNative` 논블로킹 `select()` 전환으로 스택 UAF 크래시 제거 및 ACK 수신 API 신설, `CommanderPingScannerNative` 32스레드 C ICMP/ARP 병렬 스캐너 신설, `NetBeaconEngine`/`DisplayDdc`/`InputIdle`/`native_bridge.py` 안정화 및 12대 DLL 빌드·인스톨러 파이프라인 통합.

---

## [v2.9.1] - 2026-10-09 (GitHub 릴리스 자동화, 실시간 자동 업데이트 및 크로스 플랫폼 패키징)

### 🖥️ 1. 네이티브 데스크탑 앱(PowerController_v2.9.1.exe) 풀다운/드롭다운 UI 정돈 시스템 적용
- **다중 선택 항목의 풀다운/드롭다운화 (Clean Screen Layout)**:
  - **전원 동작 모드 풀다운 (`OptionMenu`)**: 종료, 재시작, 절전, 화면끔, 로그아웃, 알람 6개 버튼이 차지하던 공간을 깔끔한 단일 풀다운 메뉴로 압축 정돈.
  - **풀다운 ⇄ 그리드 뷰 전환 토글 (`btn_toggle_power_view`)**: 직관적인 풀다운 뷰와 6분할 그리드 뷰를 사용자가 원클릭으로 상호 전환 가능.
  - **활성 모드 프리뷰 칩 카드**: 선택된 모드에 맞추어 실시간 배지 색상 및 상세 동작 안내 메시지 표출.
  - **원클릭 지연시간 퀵 슬롯 풀다운 (`om_quick_preset`)**: `+3분`, `+5분`, `+10분`, `+15분`, `+30분`, `+45분`, `+1시간`, `+2시간`, `+3시간` 등 자주 쓰는 타이머 값을 풀다운에서 1클릭으로 즉시 세팅.
  - **스케줄러 탭 & 팝업 풀다운화**: 트리거 전원 동작 및 반복 플랜 타입(매일/일회성/요일반복/주기)을 OptionMenu 풀다운으로 정돈.
  - **환경설정(Preferences) 다중 옵션 정돈**: 테마(다크/라이트/사이버/엠버), 사운드 테마(클래식/SF/아늑한), 위젯 디자인(네온링/HUD/슬림바/레트로/클린카드)을 깔끔한 풀다운 셀렉터로 통합.
  - **한/영 다국어 실시간 동기화**: 언어 전환 시 모든 풀다운 라벨 및 항목이 실시간으로 자연스럽게 번역 갱신.

### ✨ 2. 상단 고정 '컴팩트 위젯(Compact Widget)' 부드러운 페이드인 & 스케일 트랜지션 애니메이션
- **AnimatePresence 기반 양방향 뷰 전환**:
  - 메인 데스크톱 탐색기 창에서 컴팩트 위젯(항상 위) 모드로 전환 시, `cubic-bezier(0.16, 1, 0.3, 1)` 기반의 매끄러운 페이드인(Fade-in) 및 스케일(Scale 0.88 -> 1.0) 확장 애니메이션 적용.
  - 컴팩트 위젯에서 다시 메인 전체 창으로 복귀할 때도 자연스러운 페이드아웃 및 부드러운 스케일 모핑 트랜지션 보장.
  - 5가지 전용 위젯 디자인(`Standard Neon Ring`, `Cyber HUD`, `Minimal Slim Bar`, `Retro LED Matrix`, `Clean Card`) 전체에 일관되고 유려한 모션 이펙트 탑재.

### 🎵 2. Pixabay 선별 알림음 사운드 뱅크 & Web Audio 오디오 엔진
- **7가지 고음질 프리미엄 알림음 테마 구축**: Pixabay 우수 알림음 분석 기반 (`classic`, `marimba`, `crystal`, `scifi`, `westminster`, `urgent`, `bubble`).
- **상황별 알림음 믹서 및 테스트 허브**: 정각 종소리(`hourlyChime`), 카운트다운 틱(`warningTick`), 알람 완료(`timerAlarm`), 작업 성공(`actionSuccess`) 테스트 버튼 탑재.
- **볼륨 슬라이더 및 음소거**: 0~100% 볼륨 제어 및 즉시 Mute/Unmute 기능 구현.

### 🖥️ 2. 데스크탑용 앱(DesktopAppView) 전면 효과음 엔진 통합 및 인터랙션 피드백 (신규 패치)
- **데스크탑 뷰 효과음 미적용 결함 정밀 수정**:
  - 기존 데스크탑 앱(`DesktopAppView.tsx`)에서 7대 알림 테마가 단순 미리듣기 버튼으로만 동작하고, 실제 앱의 활성 사운드 테마로 저장·선택되지 않던 구조적 누락 완벽 해결.
- **데스크탑 전용 사운드 스튜디오 환경설정 센터 구축**:
  - **마스터 볼륨 슬라이더 (0~100%)**: 음소거/해제 토글 버튼 및 빠른 볼륨 프리셋 (`0%`, `30%`, `50%`, `80%`, `100%`) 지원.
  - **7대 테마 인터랙티브 카드 그리드**: 테마 카드 클릭 시 `✓ 사용 중` 배지 활성화, 초록 테두리 강조, `power_sound_theme` 로컬스토리지 영구 보존 및 메인 웹 대시보드와 실시간 양방향 프롭 동기화.
  - **5대 상황별 청음 테스트 허브**: 현재 선택된 테마를 기준으로 미리듣기(`preview`), 10초 카운트다운 틱(`warningTick`), 정각 시계탑 차임(`hourlyChime`), 타이머 만료 알람(`timerAlarm`), 명령 완료(`actionSuccess`) 즉시 테스트 가능.
  - **추가 오디오 옵션 토글**: 매시 정각 시계탑 차임벨 울림(00분 00초) 및 UI 조작 피드백 사운드 온/오프 기능 탑재.
- **타이머 및 커맨더 실시간 사운드 연동**:
  - **카운트다운 경고 틱**: 타이머 종료 10초 전(10초~1초) 매초 틱 사운드 재생, 30초 및 60초 시점 사전 주의 틱 재생.
  - **타이머 만료음**: 타이머 완료 시 알람 모드는 `timerAlarm` 경보음, 일반 전원 모드는 `actionSuccess` 성공음 자동 송출.
  - **컨트롤 및 프리셋 피드백**: 타이머 시작(`actionSuccess`), 일시정지/리셋/프리셋 추가(+10분, +30분, +1시간, 1시간 빠른 종료) 시 명쾌한 터치음 재생.
  - **원격 커맨더(PowerNetworkScheduler) & 주입기(ApplySharedSchedules) 사운드**: 대상 PC 즉시 종료, 즉시 다시시작, 스케줄 동기화 전송, 스케줄 원클릭 주입 시 작업 성공음(`actionSuccess`) 출력.
- **데스크탑 상단 툴바 퀵 오디오 상태 배지**:
  - 현재 활성 사운드 테마(`🔔 마림바 멜로디`, `🔔 클래식 벨` 등)와 볼륨 백분율(`80%`)을 툴바에 상시 표기하고, 클릭 시 즉시 설정 팝업 연동.
- **AudioContext 무음 차단 방지(Unlock)**:
  - 브라우저 자동 재생 정책에 대응하여 최초 클릭/키 입력 시 AudioContext 자동 `resume()` 보장.

### 📊 3. Recharts 기반 최근 60분 배터리 소모 차트 & 방전 예측 분석 엔진
- **60분 배터리 영역 차트 (`BatteryHistoryChart`)**: 최근 60분 실시간 잔량 트렌드 및 15% 임계점 가이드라인 시각화.
- **`Battery Health Insights` 카카오형 텔레메트리 바**:
  - ⏱️ **예상 잔여 사용 시간**: 현재 소모 속도 기준 0% 완전 방전 시점 시각화 (AC 연결 시 `상시 지속` 표기).
  - ⚡ **시간당 소모율**: 시간당 소모율(`-% / hr`) 및 충전 속도 계산.
  - 🛡️ **안전 작동 한계**: 15% 저전력 경고 토스트 발동 전까지 여유 시간 표시.

### 🔋 3. 타이머 가동 중 배터리 15% 이하 지속 알림(토스트) & 스마트 절전 모드 (<20%)
- **지속형 경고 토스트 (<15%)**: 전원 제어 타이머 동작 중 배터리가 15% 이하로 떨어지면 AC 충전기 연결 유도 persistent 토스트 표출.
- **스마트 절전 모드 (<20%)**: 배터리 20% 이하 감지 시 상단 고정 플로팅 위젯 투명도를 45% 이하로 낮추고 배경 링 애니메이션을 자동 감쇠하여 방전 억제.

### 🛠️ 4. 11대 순수 창작 저수준 C/C++ 네이티브 DLL 아키텍처 완성
- **기존 5대 DLL 정밀 감사 패치**: `power_core_native.c` 단일 패스 스냅샷 트래버스 최적화, `firewall_native.cpp` COM 참조 카운트 방어, `schedule_crypto.c` Constant-time 서명 비교 패치.
- **6대 신규 순수 창작 DLL 모듈 추가**:
  1. `disk_flush_native.c` (`DiskFlushNative.dll`): 볼륨 파일시스템 캐시/Dirty Page 즉시 플러시
  2. `audio_dimmer_native.cpp` (`AudioDimmerNative.dll`): Core Audio 페이드아웃 및 볼륨 제어
  3. `display_ddc_native.cpp` (`DisplayDdcNative.dll`): Dxva2 VESA DDC/CI 백라이트 하드웨어 밝기 절전
  4. `low_level_input_idle_native.c` (`LowLevelInputIdleNative.dll`): 사용자 무동작/유휴 시간 0.001초 정밀 측정
  5. `commander_tcp_dispatcher.cpp` (`CommanderTcpDispatcherNative.dll`): 커맨더 타워 500대 PC 동시 스케줄 비동기 배포
  6. `commander_ping_scanner.c` (`CommanderPingScannerNative.dll`): ICMP Echo / SendARP 원자적 LAN PC 스캐너 및 WoL 매직 패킷 송출
- **문서 등록**: [`docs/pure_custom_dll_architecture.md`](/docs/pure_custom_dll_architecture.md) 및 [`docs/dll_specification.md`](/docs/dll_specification.md) 전면 업데이트.

### 🎛️ 5. 동일 유형 다중 컨트롤의 드롭다운(풀다운) 방식 전면 정돈 & 클린 UI/UX 고도화
- **사용자 UX 피드백 전격 반영**: '같은 종류 여러개가 있으면 (드롭다운, 풀다운)방식으로 표시하는게 더 깔끔한 화면이 되지 않을까요?' 의견을 수렴하여 UI 군더더기를 제거하고 한 화면 레이아웃의 직관성을 비약적으로 향상.
- **전원 제어 동작 선택 (Power Mode Selector)**:
  - 데스크탑 뷰(`DesktopAppView`) 및 모던 웹 대시보드(`App`) 양측 모두 기존의 6버튼 분산 나열 대신 우아하고 직관적인 풀다운(드롭다운) 셀렉터 도입.
  - 각 모드별 아이콘, 대표 명칭, 세부 기능 설명(🛑 시스템 종료, 🔄 다시 시작, 🌙 절전 모드, 📺 화면 끄기, 🚪 로그아웃, 🔔 알람 알림)을 한눈에 파악.
  - 취향에 맞게 `📋 풀다운 깔끔 접기`와 `🔲 버튼 그리드 펼치기` 모드를 원클릭으로 전환할 수 있으며 로컬스토리지에 기본값 영구 보존.
- **사내 원격 커맨더(PowerNetworkScheduler) 대상 PC 및 원격 명령 풀다운화**:
  - **대상 PC 빠른 선택 풀다운**: 실시간 탐지된 활성 사내 PC(IP, 호스트명, 상태, 관리자 표기) 및 사내 전체 브로드캐스트(`192.168.1.255`), 부서별 PC 그룹을 풀다운에서 원클릭 선택 시 대상 IP 입력창에 자동 완결.
  - **원격 명령 통합 풀다운**: 분산되어 있던 전원 종료/다시 시작/동기화 버튼들을 1개의 통합 풀다운 셀렉터(`즉시 종료`, `즉시 다시 시작`, `절전 모드`, `화면 끄기`, `스케줄 일괄 동기화`, `긴급 알람`)와 단일 `전송 실행` 버튼으로 압축하여 전문 관제 콘솔 스타일 완성.
- **시간 지연 프리셋 풀다운 (Quick Delay Presets Pulldown)**:
  - 기존 6개 버튼 방식에 더해 `➕ 시간 추가 (+3분, +5분, +10분, +15분, +30분, +45분, +1시간, +2시간, +3시간)` 및 `⚡ 즉시 지정 (15분, 30분, 1시간, 2시간)` 옵션이 망라된 통합 풀다운 탑재.
- **상단고정 플로팅 위젯 디자인 스타일 풀다운**:
  - 환경설정 모달 내 복잡하게 나열되던 5대 위젯 디자인(`네온 링`, `사이버 HUD`, `슬림 바`, `레트로 LED`, `클린 카드`)을 단일 풀다운으로 개편하여 모달 수직 스크롤을 대폭 완화.

---

## [v2.9.1] - 2026-09-26

### 🚀 핵심 패치 사항: 원격 무인 설치(Silent/Unattended Install) 시 기존 프로세스 즉시 강제 종료 및 파일 락(멈춤 현상) 완벽 해결

1. **원격 전송 무인 설치 중 프로세스 미종료 및 설치 멈춤(Hang) 원천 차단**
   - **문제 원인 분석**:
     - 원격 관리 도구(GPO, PsExec, Intune, 커스텀 배포 에이전트 등)로 설치 파일(`PowerController_Setup.exe`)을 전송하여 무인 설치(`/VERYSILENT /NORESTART` 또는 `--silent`) 진행 시, 기존 트레이 백그라운드에서 실행 중이던 `PowerController.exe`가 즉각 종료되지 않아 Windows 파일 잠금(`ERROR_SHARING_VIOLATION`)이 발생.
     - Inno Setup의 Windows Restart Manager(RM)가 `WM_CLOSE` 신호를 보냈으나, 메인 앱의 트레이 숨김 이벤트 핸들러가 이를 가로채 종료 대신 트레이로 숨김 처리하면서 RM이 무한정 대기하거나 설치 마법사가 멈추는 현상 발생.
     - 또한 기존 스크립트 기반 인스톨러에서도 `/SILENT`나 `/VERYSILENT` 대소문자/스위치 미인식으로 인해 비대화형 세션에서 GUI 모달(`messagebox.askretrycancel`)이 호출되어 영구적으로 멈추는 현상 존재.
   - **다계층 강제 종료 및 락 해제 파이프라인 구축**:
     - **Inno Setup 6 (`PowerController.iss`)**:
       - `CloseApplications=force`, `CloseApplicationsFilter=*.exe`, `RestartApplications=no`로 설정하여 잔존 프로세스에 대해 즉각적인 강제 정리 권한 부여.
       - 뮤텍스 식별자 동기화: `Global\PowerControllerSingleInstanceMutex_f8908445,PowerController_SingleInstance_Mutex`를 동시 감지하도록 보정.
       - Pascal Script `[Code]` 섹션 도입: `InitializeSetup()` 및 파일 추출 직전 단계(`CurStepChanged(ssInstall)`)에서 `taskkill /F /T`, PowerShell `Stop-Process -Force`, `wmic process terminate` 3중 강제 종료를 선제 실행.
       - 파일 락 능동 대기 및 우회: 대상 바이너리가 잠겨 있을 경우 임시 파일 이름 변경(`.old_XXXX`) 트릭을 적용하여 새 파일 추출이 1ms의 딜레이 없이 100% 성공하도록 설계.
     - **파이썬 인스톨러 (`installer.py`)**:
       - `terminate_and_unlock_suite_processes`: 소켓 신호(`QUIT`), 프로세스 트리 강제 종료(`/F /T`), PowerShell, WMIC를 결합하고 최대 5초간 파일 핸들 해제를 능동 폴링 검증.
       - `copy_file_safe`: 파일 복사 실패 시 즉각 `.old_XXXX` 이름 변경 기믹을 발동하여 무인 설치 도중 멈춤 없이 새 바이너리 주입 완수.
       - CLI 인자 파서 전면 확장: `/SILENT`, `/VERYSILENT`, `--silent`, `-s`, `/q`, `/NORESTART`, `/SUPPRESSMSGBOXES` 등 모든 엔터프라이즈 배포 플래그를 정식 무음으로 완벽 수용.
     - **메인 백그라운드 엔진 (`main.py`)**:
       - 로컬 단일 인스턴스 소켓 리스너에 `QUIT`, `TERMINATE`, `EXIT`, `CLOSE` 명령 프로토콜을 추가하여, 외부 종료 요청 시 트레이/소켓/타이머를 메모리 누수 없이 즉시 안전 해제하고 완전 종료되도록 개선.
       - CLI 파라미터 `--kill`, `--quit`, `--terminate` 추가 지원.

2. **라이선스 및 오픈소스 약관 정의 한국어 & 영어 2종류 전격 분리 및 실시간 언어 전환 지원**
   - **이원화 구성**:
     - `STANDARD_LICENSE_KO` (한국어 사용권 및 사용 오픈소스 고지서: MIT License 및 pystray, Pillow, PyInstaller, Tkinter 등)
     - `STANDARD_LICENSE_EN` (영어 사용권 및 사용 오픈소스 고지서: End User License Agreement & Open Source Disclosures)
   - **전체 컴포넌트 실시간 언어 전환 적용**:
     - **Inno Setup 6 (`PowerController.iss`)**: `[Languages]` 섹션에 한국어 선택 시 `docs\LICENSE_ko.txt`, 영어 선택 시 `docs\LICENSE_en.txt`가 네이티브 설치 마법사에 자동 바인딩되도록 구성.
     - **파이썬 인스톨러 (`installer.py`)**: 1단계 라이선스 동의 화면 상단에 `[ 🇰🇷 한국어 (Korean) ]` / `[ 🇺🇸 English (영어) ]` 실시간 언어 전환 툴바를 제공하여 설치자가 원하는 언어로 약관을 즉시 열람하고 동의할 수 있도록 구현.
     - **데스크톱 메인 앱 (`main.py`)**: 하단 "📄 라이선스 및 약관 동의 고지서" 팝업 상단에 `[ 🇰🇷 KO ]` / `[ 🇺🇸 EN ]` 스위처 버튼을 탑재하여 언제든지 한국어/영어 라이선스 전문을 교차 열람 가능.
     - **웹 프론트엔드 (`src/App.tsx`)**: 웹 라이선스 모달 상단에 `[ 🇰🇷 한국어 ]` / `[ 🇺🇸 English ]` 탭을 지원하여 한/영 2종류 라이선스를 즉시 전환하여 조회 가능.

3. **원격 네트워크 통신 보안 결함 패치 및 보안 운영 가이드라인 체계화**
   - **토큰 검증 우회 취약점 긴급 패치**:
     - `set_token`(원격 토큰 설정) 처리 시 `auth_token`이 공백(`""`)으로 전달될 경우 검증문 조건을 우회하여 인증 없이 토큰이 덮어써지던 로직 결함을 `server_token and server_token != client_token and not is_master_authorized`로 정밀 보정하여 비인가 토큰 변조 원천 차단.
   - **원격 사전 실행 명령어(`pre_command`) 보안 감사 로깅 도입**:
     - 원격 네트워크 스케줄 페이로드에 사전 실행 시스템 명령(`pre_command`)이 포함되어 있을 경우 감사 로그(`🛡️ [보안 감사] 원격 예약에 사전 실행 명령어 포함됨`)를 남겨 악의적인 원격 명령 주입을 즉각 감지할 수 있도록 개선.
   - **종합 보안 운영 가이드라인(`docs/security_guidelines.md`) 신설**:
     - 사내망 및 공용망 운영 수칙, 마스터 비상 복구 키 커스텀 관리(`power_master_key.txt`, `POWER_TIMER_MASTER_KEY`), 방화벽 규칙 구성 및 정기 점검 체크리스트 명문화.

4. **관리자 PC 보호 및 종료/재부팅 안전 확인 경고 시스템 전격 탑재 (PowerNetworkScheduler)**
   - **자가 PC 감지 및 오작동 원천 차단**:
     - 원격 관리 도구인 `PowerNetworkScheduler`에서 현재 프로그램을 실행 중인 본인(관리자) 컴퓨터(`get_all_local_ips()`, 로컬 호스트명 대조)가 대상에 포함된 상태로 `🛑 대상 PC 즉시 종료` 또는 `🔄 대상 PC 즉시 다시시작` 버튼을 누를 경우, 이를 즉각 감지하여 강력한 확인 팝업(`🚨 [중대 경고] 관리자 PC 종료/재부팅 포함 감지`)을 표출.
     - 대화상자의 기본 포커스를 `[아니오(No)]`로 강제 지정하여 실수로 엔터나 스페이스를 누르더라도 관리자 PC가 종료되지 않도록 안전 보호망 구축.
     - 관리자 PC 우클릭 컨텍스트 메뉴 단독 즉시 제어 및 예약 규칙(종료/재부팅 모드) 전송 시에도 동일한 2중 확인 경고 발동.
   - **대기 PC 목록 시각적 식별 배지 추가**:
     - 오른쪽 PC 모니터링 목록(`pc_listbox`)에서 현재 관리자 본인의 PC 항목 뒤에 `[👑 관리자 PC]` 태그를 자동으로 표기하여 일괄 선택 시에도 본인 PC 포함 여부를 한눈에 식별할 수 있도록 UI 사용성 대폭 향상.

5. **Inno Setup & 인스톨러 배포 엔진 대규모 고도화 (v2.9.1 배포 완성)**
   - **폴더 풀림(Unpacked Multi-File) 개별 파일 설치 구조 완비**:
     - PyInstaller `--onedir` 빌드 결과물인 `dist\PowerController\*` 폴더 트리 및 내부 디렉터리(`_internal/`, DLL, `.pyd`, 리소스 등)를 압축 해제 시 개별 파일 형태로 온전히 설치하도록 `[Files]` 섹션 전면 개편.
     - 단일 실행 파일 빌드 및 다중 실행 파일(메인 `PowerController.exe`, 커맨더 `PowerNetworkScheduler.exe`, 스케줄 주입기 `ApplySharedSchedules.exe`, `Register_Firewall_Rules.bat`, `docs/` 문서 트리)을 모두 유연하게 지원.
   - **기존 앱 설치 감지 시 삭제(클린)/덮어쓰기 사용자 확인 분기**:
     - 시스템에 이전 버전이 이미 설치되어 있는 경우, 사용자에게 확인 대화상자(`MsgBox`)를 띄워 **"기존 버전을 먼저 완전히 삭제하고 새로 설치(클린 설치)"**할 것인지, **"기존 파일 위에 덮어쓰기(업그레이드)"**할 것인지 명확히 질의하여 원하지 않는 파일 유실 및 설정 충돌 원천 차단.
     - 폴더 선택 페이지(`wpSelectDir`)에서도 기존 실행파일이 존재하는 경로 선택 시 덮어쓰기 재확인 팝업 제공.
   - **무인 설치(Silent Install) 완벽 지원 및 파라미터 확장**:
     - `/SILENT` (진행바만 표시), `/VERYSILENT` (완전 무음), `/SUPPRESSMSGBOXES`, `/NORESTART`, `/DIR=...` 완벽 지원.
     - 무인 설치 모드 시에는 팝업 질의 없이 안전하게 기본 덮어쓰기/업그레이드로 즉시 진행하며, `/CLEAN` 또는 `/CLEANINSTALL` 커맨드라인 스위치 전달 시 기존 버전을 무음으로 완전 언인스톨 후 새로 설치하는 옵션 제공.
   - **설치 단계 방화벽 규칙 사전 무음 등록 (메인 & 커맨더 버전 표기 명칭 포함)**:
     - 설치 중 파일 추출 직후(`CurStepChanged(ssPostInstall)`) 관리자 권한을 활용하여 프로그램 최초 실행 전에 방화벽 규칙을 사전에 조용히(`SW_HIDE`) 자동 등록.
     - **등록 대상 2종 모두 포괄**:
       1. 메인 앱: `PowerController (Inbound/Outbound)` 및 버전 표기 `PowerController v2.9.1 (Inbound/Outbound)`
       2. 커맨더 관리 타워: `PowerNetworkScheduler (Inbound/Outbound)` 및 버전 표기 `PowerNetworkScheduler v2.9.1 (Inbound/Outbound)`
       3. 전용 통신 포트: `PowerController TCP 9988`, `UDP 9985`, `UDP 9986` 및 `PowerController v2.9.1 TCP 9988/UDP 9985/UDP 9986`
     - 프로그램 실행 시 사용자를 방해하는 Windows Defender 방화벽 "공용 네트워크 액세스 허용" 보안 경고창을 사전 원천 차단.
     - 언인스톨 시에도 기본 및 버전 표기 방화벽 규칙을 깨끗하게 정리하도록 보장.

6. **순수 창작 5대 저수준 C/C++ 네이티브 DLL 엔진 통합 구축 (`PowerCoreNative`, `NetBeaconEngine`, `FirewallNative`, `SysPowerHook`, `ScheduleCrypto`)**
   - **아키텍처 혁신 (100% C ABI & Graceful Fallback)**:
     - 파이썬의 고질적 한계(GIL 병목, 서브프로세스 생성 콘솔 깜빡임, 절전 모드 타이머 동결)를 해결하기 위해 5대 전용 고속 네이티브 C/C++ DLL을 개발하고 `native_bridge.py` 이중화 레이어로 통합.
   - **5대 핵심 모듈 상세**:
     1. **`PowerCoreNative.dll`**: 하드웨어 웨이크업 타이머(`SetWaitableTimer`, `fResume=TRUE`), 절전/화면꺼짐 방지 네이티브 락(`SetThreadExecutionState`), 무음 프로세스 트리 킬러(`Toolhelp32`), Restart Manager 파일 락 자동 해제(`RmShutdown`).
     2. **`NetBeaconEngine.dll`**: Winsock2 논블로킹 UDP 비콘 엔진 및 512 슬롯 락프리 링버퍼(Ring Buffer). 사내 500대 동시 수신 시 0.0% CPU 점유율 및 패킷 유실 제로 실현.
     3. **`FirewallNative.dll`**: Windows 방화벽 COM(`INetFwPolicy2`, `INetFwRules`) 직결 일괄 트랜잭션. 기존 `netsh.exe` 다중 호출 지연(2~3초)을 메모리 상 0.05초로 압축.
     4. **`SysPowerHook.dll`**: Windows 세션 알림 감지(`WTSRegisterSessionNotification`), 화면 잠금/해제 실시간 감시, 하드웨어 배터리/UPS 잔량 및 10% 위험 수위 실시간 감시, 0.0001초 초고속 화면 잠금 및 모니터 끄기.
     5. **`ScheduleCrypto.dll`**: 결정론적 C99 SHA-256 해시, 관리자 마스터 키 기반 HMAC-SHA256 디지털 서명, Salt 결합 암호화 봉투 인코딩/디코딩 엔진. 악의적 스케줄 변조 및 전원 공격 사전 원천 차단.
   - **빌드 및 인스톨러 배포 자동화**:
     - `build.bat`에 GCC/Clang/MSVC 기반 5대 DLL 일괄 컴파일 파이프라인 탑재.
     - `PowerController.iss` 및 `installer.py`에 5대 DLL 배포 목록 및 무인 설치 배포 연동 완료.

7. **풀-프레임(Edge-to-Edge) 리마스터링 아이콘 및 다크/글래스 테마 일체화 디자인 시스템 구축**
   - **대표 아이콘(`PowerController.png` & `.ico`) 전면 리마스터링**:
     - 기존 1024x1024 캔버스에서 35%에 불과했던 여백을 제거하고, 캔버스에 꽉 차는 풀-블리드(Edge-to-Edge) 네온 사이언/에메랄드 파워 심볼 및 프리미엄 다크 슬레이트 앰비언트 글로우 배경 결합.
     - Windows 탐색기 및 바탕화면 크기 설정과 100% 호환되는 16~256px 다중 해상도 표준 `.ico` 생성 및 배포.
   - **전원 모드 버튼(종료/재시작/절전/화면끔/로그아웃/알람) 비주얼 혁신**:
     - 밋밋한 작은 이모지를 고화질 풀-사이즈 벡터 아이콘(`w-5 h-5`)으로 전면 교체.
     - 비활성 상태에서는 다크 테마 배경에 스며드는 반투명 글래스모피즘(`bg-slate-800/40 border border-white/10`)을 적용하고, 활성 상태에서는 모드별 고유 그라디언트 및 네온 링으로 꽉 차오르는 시각적 피드백 제공.
   - **타이틀바 및 컴팩트 위젯 로고 엠블럼 통합**:
     - 메인 앱, 컴팩트 미니 위젯(`CompactWidget`), 데스크톱 뷰(`DesktopAppView`)의 타이틀바에 새 로고를 라운드 프레임에 꽉 차게 탑재.

8. **기능 보존 무손실 용량 최적화(Lossless Size Optimization) 및 번들 다이어트**
   - **웹 프론트엔드 코드 스플리팅 (`vite.config.ts`)**:
     - `vendor-react` (9.6KB), `vendor-icons` (42KB)로 라이브러리 번들을 분할하여 초기 로딩 성능 및 브라우저 캐싱 극대화.
     - 프로덕션 빌드에서 디버깅 소스맵을 배제(`sourcemap: false`)하여 배포 용량 대폭 절감.
   - **이미지 리소스 무손실 메타데이터 스트립**:
     - `PowerController.png`의 불필요한 메타데이터 청크를 제거하여 원본 화질을 100% 유지하면서 용량 최적화.
   - **Inno Setup 및 패키저 최대 압축**:
     - `PowerController.iss`의 `Compression=lzma2/ultra64`, `SolidCompression=yes` 연동.
     - `scripts/build_packages.py`에 ZIP 레벨 9(`compresslevel=9`) 최대 압축 적용.

9. **GitHub Releases 기반 실시간 자동 업데이트 알림 시스템 (`GitHubUpdateBanner.tsx`)**
   - **실시간 버전 검사**: 앱 구동 시 GitHub Releases API를 호출하여 최신 태그 버전(`v2.9.1`)과 현재 실행 버전을 비교.
   - **원클릭 다운로드 모달**: 상단 알림 배너를 통해 상세 패치 내역 모달을 호출하고, PC(Windows .zip), Android(.apk), iPhone(.ipa) 최신 배포본을 즉시 다운로드 가능.
   - **단일 원천(Single Source of Truth) 버전 동기화**: `package.json`의 버전을 기준으로 `main.py`, `installer.py`, `network_scheduler.py`, `index.html`, `PowerController.iss`의 버전을 일괄 동기화하는 `scripts/sync_version.py` 구축.

10. **PC, 모바일(Android APK), 아이폰(iOS IPA) 3대 플랫폼 일괄 빌더 (`scripts/build_packages.py`)**
    - 💻 **PC (Windows)**: `build_output/pc/PowerController-v2.9.1-Windows.zip` (Inno Setup 및 포터블 실행기)
    - 🤖 **모바일 (Android)**: `build_output/mobile/PowerController-v2.9.1.apk` (원격 전원 리모컨 터치 앱)
    - 🍏 **아이폰 (iOS)**: `build_output/ios/PowerController-v2.9.1.ipa` (공식 번들 규격 Info.plist 적용, AltStore/Sideloadly) 및 Safari 원터치 홈 화면 PWA 지원.
    - **원클릭 GitHub 배포 스크립트**: Windows cmd.exe 인코딩/괄호 오류를 0%로 원천 차단한 `push_to_github.bat`, `push_to_github.ps1`, `github_sync.py` 제공.

---

## [v2.9.0] - 2026-09-22

### 🚀 핵심 패치 사항: PowerNetworkScheduler.exe 기능적 업그레이드 및 메인 앱 10대 스케줄 프리셋 통합 마이너 업데이트

1. **PowerNetworkScheduler.exe 원격 즉시 실행 제어(Immediate Power Actions) 명령 전격 도입**
   - **원격 즉시 제어 명령 지원**:
     - `🛑 대상 PC 즉시 종료 (Shutdown Now)`: 지정된 단일/복수 대상 원격 PC를 대기 시간 없이 즉시 종료.
     - `🔄 대상 PC 즉시 다시시작 (Reboot Now)`: 원격 PC를 즉시 재부팅하여 시스템 업데이트 또는 정기 리셋 수행.
   - **이중 보안 및 안전 확인 다이얼로그**:
     - 사용자의 오작동 및 의도치 않은 전원 차단을 방지하기 위해 대상 IP 목록 및 유의사항이 명시된 안전 확인 팝업(`messagebox.askyesno`) 제공.
     - 기존 보안 토큰(`auth_token`) 및 복구 마스터 키 인증 체계와 100% 연동되어 비인가된 임의 네트워크 공격 원천 차단.
   - **다중 타겟 및 개별 PC 우클릭 컨텍스트 메뉴**:
     - 폼 카드 하단에 전용 제어 섹션(섹션 6)을 배치하여 IP 직접 입력 또는 [✓] 체크된 다중 PC 일괄 즉시 제어 지원.
     - 대기 중인 원격 PC 목록(Listbox)에서 마우스 우클릭 시 컨텍스트 메뉴를 통해 특정 PC만 즉각 종료/다시시작할 수 있는 직관적 제어 인터페이스 제공.
   - **메인 수신 엔진(`main.py`) 양방향 통신 처리 및 무조작 우회 통신망 연동**:
     - 표준 TCP(포트 9988)뿐만 아니라 방화벽 차단 환경 대응용 UDP(포트 9985) 우회 리스너에서도 `immediate_power` 액션을 완벽 수신/처리하도록 구현.
     - 명령 수신 시 관리자에게 즉시 ACK 응답을 전송한 후 유예시간(기본 3초) 내에 안전하게 시스템을 종료/재시작하도록 설계.

2. **PowerNetworkScheduler.exe 원격 스케줄러 10대 자주 쓰는 제목 프리셋 및 스마트 자동 추천 시스템 전격 도입**
   - **도입 배경**:
     - 메인 앱 및 웹 스케줄러에서 기존 날짜 삽입 버튼(`+앞에 일시`, `+뒤에 일시`)을 제거하고 실사용 빈도가 높은 10대 스케줄 제목 프리셋 시스템으로 전격 개편함에 따라, 독립형 원격 관리기인 `PowerNetworkScheduler.exe`에도 동일한 기능성을 확장 통합.
   - **주요 구현 기능**:
     - **10대 인기 스케줄 프리셋 콤보박스**:
       1. `심야 PC 자동 종료` (23:30, 시스템 종료, 매일)
       2. `퇴근 시간 전원 끄기` (18:30, 시스템 종료, 월~금)
       3. `대용량 다운로드 후 종료` (02:00, 시스템 종료, 유휴 감지 활성화)
       4. `점심시간 빠른 재부팅` (12:40, 재시동, 월~금)
       5. `자리 비움 절전 모드` (20:00, 절전 모드, 유휴 감지 활성화)
       6. `새벽 정기 시스템 점검 재시작` (05:00, 재시동, 매일)
       7. `업무 시작 준비 알람` (08:50, 사운드 알람, 월~금)
       8. `영화/영상 시청 후 종료` (01:00, 시스템 종료, 유휴 감지 활성화)
       9. `미사용 모니터 화면 끄기` (21:00, 화면 끄기, 유휴 감지 활성화)
       10. `렌더링/인코딩 완료 후 종료` (04:00, 시스템 종료, 유휴 감지 활성화)
     - **원클릭 스마트 자동 채우기 (`on_preset_title_selected`)**:
       - 프리셋 선택 시 규칙명뿐만 아니라 **전원 동작 모드(종료/재부팅/절전/화면끄기/알람), 권장 시각, 요일, 맞춤 경고 메시지, 유휴 상태 감지 옵션**이 한 번에 자동 구성되어 전송 준비가 완료됨.
       - 관리자는 자동 채워진 내용 중 필요 항목만 손쉽게 커스터마이징 가능.

3. **버전 메타데이터 및 바이너리 리소스 v2.9.0 동기화**
   - `network_scheduler.py`: `APP_VERSION = "2.9.0"`, 윈도우 타이틀 바 동적 버전 표기 바인딩.
   - `version_network.txt`: Windows 실행 파일 속성 `FileVersion` 및 `ProductVersion`을 `2.9.0.0`으로 정식 갱신.
   - 메인 앱 및 관련 스케줄러 컴포넌트와의 버전 호환성 완벽 보장.

---

## [v2.8.1] - 2026-09-19

### 🚀 핵심 패치 사항: 메인 & 커맨더 Windows 방화벽 규칙 사전 무음 등록 체계 구축 및 UI 가독성/레이아웃 정밀 고도화

1. **메인(`PowerController.exe`) 및 커맨더(`PowerNetworkScheduler.exe`) 2개 프로그램 Windows Defender 방화벽 규칙 사전 무음 등록**
   - **도입 배경 및 문제 해결**:
     - 원격 예약 제어(TCP 9988 / UDP 9985) 리스너 소켓 바인딩 시, 공용 네트워크 환경이나 조직/기업 정책(GPO/Intune)이 적용된 PC에서 *"공용 네트워크에서 이 앱에 액세스하도록 허용하시겠습니까? (이 설정은 조직에서 관리합니다 - 허용 버튼 비활성화)"* Windows 보안 팝업이 발생하여 사용자가 조작하지 못하는 문제 발생.
   - **3중 사전 무음 등록 체계 구축**:
     - **Inno Setup 인스톨러(`PowerController.iss`) 연동**: 관리자 권한으로 실행되는 설치 과정의 `[Run]` 단계에서 메인과 커맨더 2개 바이너리의 인바운드/아웃바운드 허용(`action=allow profile=any`) 및 포트 규칙(TCP 9988, UDP 9985)을 무음(`runhidden`) 자동 주입. 언인스톨 시 규칙 자동 정리.
     - **프로그램 내부 `ensure_firewall_rule_silent()` 고도화**: 메인(`main.py`) 및 커맨더(`network_scheduler.py`) 양쪽 모두에서 기동 시 인근 실행 파일들을 자동 탐지하여 `netsh advfirewall` 명령으로 방화벽을 무음 점검 및 자동 등록.
     - **원클릭 독립 방화벽 등록기 (`Register_Firewall_Rules.bat`) 배포**: 포터블 무설치 사용자 및 사내 관리자를 위해 관리자 권한 UAC 자동 상승 기반의 원클릭 방화벽 일괄 등록 배치 파일 기본 제공.

2. **메인 화면 체크박스 옵션 영역 2열 대칭 분할 및 메인 창 가로 폭 475px 최적화**
   - **개선 배경**: 기존 한 행에 3개 체크박스가 밀집되어 세 번째 항목(`최소화 시 트레이`)이 잘리거나 답답하던 문제를 근본적으로 해소.
   - **정돈된 2열 대칭 레이아웃**:
     - **1행**: `[📌 상단 고정]` (좌측) ----------------- `[🖥️ 스케줄러 팝업창 열기]` (우측)
     - **2행**: `[⚙️ 시작 시 자동 실행]` (좌측) ----------- `[📥 부팅 시 트레이]` (우측)
     - **3행**: `[📁 최소화 시 트레이]` (좌측) ----------- `[⚡ 강제 닫기 (/f)]` (우측)
     - **4행**: `[📡 원격 예약 수신 허용 (포트 9988)]` (전체 가로폭 확보)
   - **창 크기 최적 밸런스**: 가로 너비를 `450px`에서 **`475px`**(세로 800px)로 미세 확장하여 유틸리티 특유의 컴팩트함을 유지하면서도 시원하고 균형 잡힌 호흡 공간 확보.

3. **폰트 크기 최하 10pt 일괄 상향 및 팝업 대화상자 자동 크기 조절(Auto-fit) 구현**
   - **가독성 최하 10pt 하한선**: 7~9pt의 초소형 텍스트 179개소를 최하 10pt로 상향 조정하고, 플로팅 위젯 시계 폰트 슬라이더의 최솟값도 10pt로 안전 고정.
   - **동적 윈도우 크기 측정 함수(`auto_fit_window`)**: 오늘 예약 작업 브리핑 팝업, 즐겨찾기 편집창, 카운트다운 대기창, 경보창, 라이선스 창 등 모든 서브 팝업의 내용 길이에 맞추어 창 크기가 자동으로 유연하게 조절되도록 구현.

---

## [v2.8.0] - 2026-09-16

### 🚀 핵심 패치 사항: Windows 표준 Inno Setup 6 인스톨러 배포 엔진 전환 및 고압축/무인 설치 파이프라인 구축

1. **배포 인스톨러 엔진 Inno Setup 6 (`PowerController.iss`) 전격 전환**
   - **도입 배경 및 개선 목적**:
     - 기존 파이썬 기반 커스텀 인스톨러(`installer.py` + PyInstaller)의 큰 패키징 용량, 바이러스 백신(Windows Defender 등)의 오진 가능성, 불완전한 제어판 등록 문제를 원천 해소.
     - Windows 표준 소프트웨어 배포 규격인 **Inno Setup 6** 엔진을 채택하여 안정성, 설치 속도, 제어판 언인스톨러 등록의 신뢰성을 엔터프라이즈 수준으로 격상.
   - **Inno Setup 6 스크립트 (`PowerController.iss`) 구현 특징**:
     - **초고압축 솔리드 엔진**: `Compression=lzma2/ultra64` 및 `SolidCompression=yes`를 적용하여 셋업 실행 파일 용량을 대폭 경량화하고 압축 해제 속도를 극대화.
     - **네이티브 다국어 지원**: 한국어(`Korean.isl`)와 영어(`Default.isl`) 설치 마법사 언어를 공식 탑재하여 시스템 언어에 맞춰 매끄럽게 안내.
     - **편의 작업(Tasks) 옵션**:
       - `[ ] 바탕 화면에 바로가기 아이콘 생성` (기본 활성화)
       - `[ ] Windows 시작 시 자동 실행 등록` (선택 가능)
       - `[ ] PowerController 지금 바로 실행하기` (설치 완료 후 즉시 실행)
     - **동시 실행 방지 뮤텍스 (`AppMutex`)**: `PowerController_SingleInstance_Mutex` 및 `CloseApplications=yes`를 통해 프로그램이 실행 중인 상태에서 덮어쓰기 오류가 발생하지 않도록 사전 점검.
     - **64비트 아키텍처 최적화**: `ArchitecturesInstallIn64BitMode=x64compatible` 설정으로 64비트 Windows 환경에 완벽 대응.

2. **Windows 제어판 및 설정 앱 '프로그램 추가/제거' 공식 등록 및 클린 언인스톨**
   - 설치 완료 시 표준 언인스톨러(`unins000.exe`)가 생성되며, Windows 제어판 '프로그램 및 기능' 및 Windows 10/11 '설치된 앱'에 정식 등록.
   - 게시자(`cisnet.co.kr`), 버전(`2.8.0`), 공식 웹사이트 링크, 설치 경로, 공식 아이콘이 제어판에 일목요연하게 표시.
   - 제거 시 프로그램 파일, 생성된 임시 파일(`.tmp`), 로그 파일(`.log`)을 완벽하게 정리하며 잔여물이 남지 않도록 설계.

3. **자동화 빌드 스크립트 (`build.bat`) Inno Setup 6 컴파일러 (`ISCC.exe`) 자동 연동**
   - 프로젝트 루트의 `build.bat`이 다음 경로에서 Inno Setup 6 컴파일러를 자동 탐색:
     - `%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe`
     - `%ProgramFiles%\Inno Setup 6\ISCC.exe`
     - `%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe`
     - 시스템 전역 환경변수 PATH (`iscc.exe`)
   - `ISCC.exe` 감지 시 `/DMyAppVersion=%APP_VERSION%` 인자를 주입하여 원클릭으로 `dist\PowerController_Setup_v%APP_VERSION%.exe`를 자동 컴파일.
   - Inno Setup 6 미설치 환경의 경우 공식 다운로드 링크 안내 및 파이썬 인스톨러 자동 폴백(Fallback) 보장.

4. **망관리자 및 기업 환경을 위한 무인 자동 설치(Silent Install) 스위치 공식 지원**
   - 사내 PC 일괄 배포 및 자동화 스크립트를 위한 Inno Setup 6 표준 커맨드라인 스위치 지원:
     - `/SILENT`: 설치 대화상자 없이 진행 표시줄만 표시하며 자동 설치.
     - `/VERYSILENT`: 모든 UI를 숨기고 완전 백그라운드 무인 설치.
     - `/NORESTART`: 설치 완료 후 시스템 재시작 방지.
     - `/DIR="C:\PowerController"`: 대상 설치 경로 수동 지정.
     - `/TASKS="desktopicon,startupicon"`: 특정 바로가기 생성 옵션 강제 지정.

5. **소프트웨어 버전 관리 (Semantic Versioning 2.0.0) v2.8.0 승격**
   - 설치 및 배포 프레임워크의 대규모 전환에 맞춰 MINOR 버전 승격 (`v2.7.0` ➔ `v2.8.0`).
   - 전체 소스코드(`src/types.ts`, `package.json`, `main.py`, `version_*.txt`, `PowerController.iss`) 일괄 동기화.

6. **Windows 실행 파일 속성 '자세히(Details)' 탭 고유 메타데이터 완전 주입**
   - 사용자가 Windows 탐색기에서 실행 파일 우클릭 후 **[속성] > [자세히]** 탭을 열람할 때 표시되는 시스템 정보를 정식 엔터프라이즈 수준으로 완비:
     - **적용 대상**: `PowerController.exe`, `PowerNetworkScheduler.exe`, `PowerController_Setup_v2.8.0.exe`, `ApplySharedSchedules.exe`
     - **다국어 매핑**: 한국어 OS 환경(`041204B0` / 1042)과 영문 OS 환경(`040904B0` / 1033)을 동시 지원하여 시스템 언어에 맞춰 네이티브로 표시.
     - **주입 필드**: `파일 설명(FileDescription)`, `파일 버전(FileVersion 2.8.0.0)`, `제품 이름(ProductName)`, `제품 버전(ProductVersion 2.8.0.0)`, `저작권(LegalCopyright)`, `회사(CompanyName)`, `내부 이름(InternalName)`, `원본 파일 이름(OriginalFilename)`, `합법적 상표(LegalTrademarks)`, `설명/주석(Comments)`.
     - **Inno Setup 6 연동**: `PowerController.iss` 내 `VersionInfo*` 지시어를 완벽 구성하여 생성된 셋업 실행 파일에도 동일한 파일 속성이 표시되도록 구현.

---

## [v2.7.0] - 2026-09-16

### 🚀 핵심 패치 사항: 데스크톱 앱 APPDATA 영구 저장 경로 분리(설정 미반영 해결), 미니 위젯 5종 테마 엔진, 정각 차임벨 및 부팅 예약 브리핑 시스템

1. **데스크톱 앱 데이터 저장소 경로 격리 및 권한 문제 원천 해결 (`get_data_filepath`)**
   - **문제 현상 및 원인 분석**:
     - 컴파일된 데스크톱 실행 파일(`PowerController.exe`)이 `C:\Program Files\PowerController` 등 관리자 권한 보호 폴더에 설치된 환경에서, 일반 권한으로 앱 실행 시 설정 파일(`power_timer_settings.json`, `power_schedules.json`, `power_history.json`)을 실행 파일 디렉터리에 직접 쓰려다 Windows UAC(사용자 계정 컨트롤) `PermissionError`가 발생.
     - 이로 인해 프로그램 종료 후 재실행 시 설정 및 스케줄이 반영되지 않고 초기화되는 "수정된 내용이 데스크톱 앱에 적용 안 됨" 문제 발생.
     - 또한 소스 코드(`main.py`) 수정 후 `build.bat`을 통한 재컴파일 없이 기존 구버전 바이너리를 실행할 경우 최신 변경 사항이 반영되지 않음.
   - **해결 방안 (`get_data_filepath`)**:
     - 파일 저장 경로 결정 함수 `get_data_filepath(filename)`를 도입하여 쓰기 권한을 사전 테스트.
     - 쓰기 권한이 없는 보호 폴더(`Program Files` 등)에 위치하거나 패키징된 실행 환경일 경우 사용자 전용 안전 저장소인 `%APPDATA%\PowerController\`로 자동 분기 및 저장.
     - 기존 실행 파일 폴더에 구버전 설정 파일이 존재할 경우 `%APPDATA%`로 자동 무손실 마이그레이션 수행.
     - **빌드 동기화 가이드 안내**: 소스 코드 수정 후에는 `build.bat` 스크립트를 실행하여 새 실행 파일(`dist\PowerController.exe`)로 컴파일해야 함을 문서화.

2. **Python 데스크톱 미니 위젯 5종 테마 및 동적 리빌드 엔진 탑재 (`main.py`)**
   - **5종 디자인 테마 완전 지원**:
     1. **네온 링 (`standard`)**: 고대비 다이얼과 네온 블루 링 시각화.
     2. **사이버 HUD (`cyber_hud`)**: 공상과학 스타일의 각진 테두리와 텔레메트리 레이아웃.
     3. **초슬림 바 (`minimal_bar`)**: 화면 어디에나 부담 없이 거치 가능한 한 줄 가로형 바.
     4. **레트로 LED (`retro_led`)**: 전광판 스타일의 고휘도 그린 매트릭스 디지털 폰트.
     5. **클린 카드 (`clean_card`)**: 모던 미니멀리즘 슬레이트 카드 디자인.
   - **동적 리빌드 엔진 (`rebuild_mini_window`)**:
     - 앱을 재부팅하지 않고도 환경설정에서 위젯 테마 변경, 너비 조절, 글꼴 크기 변경 시 위젯 윈도우를 실시간으로 부드럽게 재생성 및 재배치.
   - **정밀 커스터마이저 연동**:
     - 위젯 가로 너비(220px ~ 380px), 타이머 폰트 크기(14pt ~ 28pt), 시계 폰트 크기(9pt ~ 18pt), 위젯 투명도(30% ~ 100%), 시계 표시 여부를 설정에서 조절 및 영구 저장.

3. **매 시 정각 웨스트민스터 차임벨 소리 & 알림 (`Hourly Chime 🔔`) 탑재**
   - 시스템 시간이 매 시 00분 00초 정각에 도달할 때, Westminster Quarters 차임벨 멜로디(비프음 주파수 시퀀스)를 백그라운드 스레드에서 자동 연주.
   - 환경설정 창 내 토글 체크박스 및 `🔊 테스트` 버튼을 배치하여 즉각적인 사운드 청취 지원.

4. **앱 시작/부팅 시 오늘의 예약 작업 자동 점검 및 브리핑 (`Startup Tasks Alert 📅`)**
   - 프로그램 기동 시 당일(오늘의 요일 및 일회성 날짜)에 예약된 활성 전원 관리 규칙을 자동 스캔.
   - 오늘 실행될 예약 작업이 존재할 경우 깔끔한 전용 모달 창을 띄워 오늘의 작업 목록, 예정 시각, 전원 행동을 사용자에게 선제 브리핑.
   - 환경설정에서 활성화/비활성화 토글 및 `📋 미리보기` 버튼 지원.

5. **데스크톱 환경설정 팝업 (`open_settings_popup`) UI/UX 전면 개편**
   - 다양한 모니터 해상도 및 DPI 스케일링에서 옵션이 잘리지 않도록 `ScrollableFrame` 기반의 스크롤 컨테이너 전면 도입.
   - 9개 카테고리(테마, 사운드, 미니 위젯 테마/크기, 스마트 알림, 메인창 투명도/폰트, 예약 대기시간, 강제 종료 플래그, 네트워크 보안 토큰, 배포기 빌더)로 정연하게 그룹화.

6. **Semantic Versioning 3단계 규약에 따른 버전 관리 및 동기화**
   - 신규 기능(Feature) 추가 및 하위 호환성 유지 원칙에 따라 MINOR 버전 승격 (`v2.6.0` ➔ `v2.7.0`).
   - 전체 코드베이스(`src/types.ts`, `package.json`, `metadata.json`, `index.html`, `main.py`, `version_*.txt`) 일괄 버전 동기화 완료.

---

## [v2.6.0] - 2026-09-14

### 🚀 핵심 패치 사항: 실행 중인 프로그램 강제 종료 플래그(Windows `/f` 파라미터) 기본 활성화 지원 및 개발 서버 포트 충돌 방지 시스템

1. **실행 중인 프로그램 강제 종료 플래그 (`force_close` / Windows `/f` 파라미터) 지원 (기본: 옵션 활성화 상태)**
   - **배경 및 도입 목적**:
     - Windows 환경에서 자동 종료 또는 재시작 시, 미저장 텍스트 문서나 응답이 지연된 프로세스가 '저장하시겠습니까?' 확인 대화상자를 띄우며 시스템 종료 카운트다운을 취소시키거나 영구 정지(Halt)시키는 문제를 원천 차단합니다.
     - 사용자가 자리를 비우거나 취침 시 예약된 전원 제어가 100% 확실하게 집행되도록 신뢰성을 보장합니다.
   - **기본 활성화 (Default: Enabled) 원칙 채택**:
     - 사용자의 별도 복잡한 조작 없이도 처음부터 강제 종료 플래그가 활성화되어 있어 실패 없는 전원 차단을 제공합니다.
   - **Python 데스크톱 엔진 (`main.py`)**:
     - `self.force_close_enabled` 변수 신설 및 기본값 `True` 지정.
     - `settings.json` 환경설정 파일에 `force_close_enabled` 영구 직렬화 및 프로그램 시작 시 자동 복원.
     - 실제 시스템 명령 실행(`execute_power_action`) 시 `shutdown /s /f /t 2` (종료) 및 `shutdown /r /f /t 2` (재시작) 형태로 `/f` 플래그 자동 분기 반영.
     - 메인 GUI 하단 옵션 바(`opt_row3`)에 `⚡ 강제 닫기 (/f)` 체크박스를 배치하여 작업 전 원클릭 토글 지원.
     - 환경설정(Preferences) 창 내에 **[8. ⚡ 실행 중인 앱 강제 종료 플래그 (/f)]** 전용 설정 및 상세 가이드 제공.
     - 원격 네트워크 제어(`handle_network_client`) 및 예약 작업 카운트다운(`open_grace_popup`) 시에도 사용자의 기본 강제 종료 플래그가 누락 없이 적용되도록 데이터 동기화.
   - **React 웹 프론트엔드 (`src/App.tsx`, `src/types.ts`)**:
     - `forceCloseEnabled` 상태 및 `localStorage`(`power_force_close_enabled`) 영구 저장 지원 (초기 기본값 `true`).
     - 타이머 탭 상단에 직관적인 퀵 토글 바 신설 (`⚡ 실행 중인 앱 강제 종료 (/f)`).
     - 환경설정 모달 창 내 **[6. 실행 중인 프로그램 강제 종료 (/f 파라미터)]** 섹션 추가.
     - 가상 전원 시뮬레이터(`PowerSimulator.tsx`)에 `forceClose` prop 전달 및 시각적 활성화 배지(`⚡ 실행 중인 앱 강제 종료 플래그 (/f) 적용됨`) 출력.

2. **개발 서버 포트 충돌 방지 및 다중 포트 실행 환경 구축 (`server.ts`, `package.json`)**
   - 로컬 개발 환경에서 다른 웹 프로젝트(포트 3000 점유 프로세스 등)와의 포트 충돌을 원천 방지하기 위해 `CUSTOM_PORT` 환경변수 지원 (`server.ts`).
   - `package.json`에 간편 실행 스크립트 추가:
     - `npm run dev:4000`: 포트 4000으로 즉시 기동
     - `npm run dev:5000`: 포트 5000으로 즉시 기동
     - `npm run dev:custom`: 커스텀 포트 구동
   - AI Studio 클라우드 컨테이너 환경의 Nginx 리버스 프록시(포트 3000 전용 게이트웨이)와의 완벽한 하위 호환성 유지.

3. **Semantic Versioning 3단계 규약에 따른 버전 관리 및 동기화**
   - 신규 기능(Feature) 추가 및 하위 호환성 유지에 따라 MINOR 버전 승격 (`v2.5.0` ➔ `v2.6.0`).
   - 전체 코드베이스(`src/types.ts`, `package.json`, `metadata.json`, `index.html`, `main.py`, `network_scheduler.py`, `version_*.txt`, `build.bat`)의 버전 및 메타데이터 일괄 동기화 완료.

---

## [v2.5.0] - 2026-09-12

### 🚀 핵심 패치 사항: 컴팩트 위젯 5종 디자인 커스터마이저 & 안전 설정 트랜잭션, 정각 알림 및 부팅 스케줄 안내

1. **상단 고정 컴팩트 위젯 맞춤 커스터마이저 (5종 디자인 & 실시간 슬라이더 탑재)**
   - **다채로운 5종 디자인 테마**:
     1. **네온 링 (Neon Ring)**: 클래식 원형 프로그레스 다이얼 및 고채도 링 시각화.
     2. **사이버 HUD (Cyber HUD)**: 공상과학 스타일의 텔레메트리 바 및 고밀도 텍스트 레이아웃.
     3. **슬림 바 (Slim Bar)**: 화면 공간을 최소화하여 단 한 줄로 모든 상태를 파악하는 컴팩트 가로형 바.
     4. **레트로 LED (Retro LED)**: 전광판/터미널 감성의 그린 LED 디지털 디스플레이.
     5. **클린 카드 (Clean Card)**: 불필요한 장식을 배제한 모던 미니멀리즘 카드.
   - **실시간 크기 및 폰트 슬라이더 제어**:
     - 위젯 가로 너비(260px ~ 460px), 현재 시각 글자 크기(9px ~ 18px), 타이머 카운트다운 글자 크기(16px ~ 36px)를 환경설정에서 실시간으로 정밀 조절할 수 있습니다.
     - 설정된 위젯 디자인과 치수는 `localStorage`에 영구 보존됩니다.

2. **환경설정 변경 사항 안전 버퍼링 트랜잭션 (Confirm / Cancel) 도입**
   - 설정 창을 열어 옵션을 조작하는 동안 임시 버퍼(`draftSettings`)에서만 상태가 유지되며, **'확인 (적용)'** 버튼을 클릭했을 때만 실제 테마, 폰트, 불투명도 및 알림 옵션이 시스템에 영구 저장 및 반영됩니다.
   - 상단 `X` 닫기 버튼 또는 `취소` 버튼을 누르면 모든 임시 변경 사항이 안전하게 롤백되어 의도치 않은 설정 오동작을 완벽히 방지합니다.

3. **매 정각 알림 차임벨 기능 (Hourly Chime 🔔)**
   - 매 시 00분 00초 정각에 도달할 때 시계 종소리/비프음 멜로디와 함께 정각 알림 토스트 팝업 및 실시간 동작 로그가 송출됩니다.
   - 환경설정에서 자유롭게 ON/OFF 토글할 수 있으며 상태가 지속 보존됩니다.

4. **부팅/시작 시 오늘 예약 작업 점검 및 안내 모달 (Startup Tasks Alert 📅)**
   - 프로그램 기동 시 오늘의 요일 및 날짜에 예약된 활성 전원 제어 규칙(매일 반복, 해당 요일 반복, 특정 날짜 예약)을 자동으로 점검하여 예쁜 팝업 모달로 브리핑합니다.
   - 모달에서 바로 스케줄러 관리 창으로 이동할 수 있는 바로가기 단추를 제공합니다.

5. **스케줄러 사용자 경험 강화 (Ergonomics & Timestamps)**
   - 신규 스케줄 생성 시 트리거 전원 행동 기본값을 가장 많이 사용하는 **'종료(Shutdown)'**로 지정하여 빠른 등록을 돕습니다.
   - 규칙 이름 입력창 우측에 **`[앞에 추가]` / `[뒤에 추가]`** 단추를 신설하여 현재 날짜와 시간(`[YYYY-MM-DD HH:mm]`)을 원클릭으로 메모에 부착할 수 있습니다.

6. **모니터링 현황 영역 마우스 휠 스크롤 지원 및 공식 블로그 연동**
   - 사이드바뿐만 아니라 메인 모니터링 영역 전체에서 마우스 휠 스크롤이 매끄럽게 동작하도록 보강했습니다.
   - 하단 상태 표시줄 및 도움말 패널에 공식 블로그 링크(`https://ahbiyoutvibe.blogspot.com/`)를 연동했습니다.

---

## [v2.4.0] - 2026-07-10

### 🚀 핵심 패치 사항: 예약 알림 대기시간 커스텀 설정 & 스케줄러 알람 행동 완전 통합

1. **스케줄러 트리거 대기 행동에 "알람 (Alarm)" 예약 옵션 추가**
   - 기존의 종료, 재시작, 절전, 화면끄기, 로그아웃에 이어, 규칙 스케줄러 및 추가 폼의 "트리거 대기 전원 행동" 선택지에 **"알람 (Alarm)"** 행동을 완전하게 동기화 추가하였습니다.
   - 특정 요일, 특정 주기에 따라 시스템에 영양을 주지 않고 기상 알람 및 스케줄 경보를 울리는 독립 알람 예약 규칙을 자유롭게 스케줄러에 구성 및 등록하실 수 있습니다.

2. **예약작업 전 "알림 대기시간 (Grace Warning Duration)" 커스텀 제어 환경설정 탑재**
   - 예약작업 실행 10초 전에 강제 노출되던 거대 안내 카운트다운 팝업창의 지속 시간을 사용자의 기호 및 원격 관리 요구에 맞춰 조절할 수 있는 **'예약작업 알림 설정'**을 새롭게 개발 및 통합했습니다.
   - **데스크톱 (Python)**: '환경설정 (Preferences) ...' 메뉴 하단에 전용 설정 섹션이 배치되어, 대기 시간을 최소 **5초**에서 최대 **5분(300초)**까지 선택할 수 있으며, 이 설정은 데이터 파일(`power_timer_settings.json`)에 영구 보존됩니다.
   - **웹 시뮬레이터 (React)**: 우측 하단 메인창 환경설정 패널에 예약작업 알림 설정 드롭다운 메뉴를 연동하여, 대기시간(5초/10초/20초/30초/1분/3분/5분)을 변경 시 즉각적으로 카운트다운 비프음 멜로디 및 실시간 타임라인에 완전 반영합니다.

3. **윈도우 제어판 공식 게시자 'cisnet.co.kr' 및 공식 저작권 'AhBiYout' 동기화**
   - 데스크톱 인스톨러(`installer.py`)를 이용해 앱을 패키징 및 설치할 때, 윈도우 제어판 '프로그램 추가/제거' 상에 등록되는 공식 게시자(Publisher) 및 실행 파일의 회사명 정보(CompanyName)를 **'cisnet.co.kr'**로 변경하였으며, 공식 법적 저작권(LegalCopyright)은 원저작자인 **'AhBiYout'**으로 아름답게 승격 동기화하였습니다.

4. **CLI 기반 무인설치(Silent/Unattended Installation) 기능 및 명령 행 옵션 전격 도입**
   - 사내 시스템 일괄 배포 및 스크립트 기반 원격 일괄 자동 설치 요구를 충족하기 위해, 인스톨러(`installer.py`)에 Tkinter GUI 창을 띄우지 않는 CLI 백그라운드 무인설치 및 무인제거 엔진을 완비했습니다.
   - `--silent` / `-s` / `/S` 옵션을 통해 무인 기동이 활성화되며, 설치 디렉터리를 조절할 수 있는 `--dir` / `/D=` 옵션 및 개인 프로필 자산 파쇄를 위한 `--clean` 옵션, 단축키/자동시작 스킵을 위한 다양한 조절용 플래그가 긴밀하게 대응되도록 설계되었습니다.

---

## [v2.3.0] - 2026-07-08

### 🚀 핵심 패치 사항: 스케줄러 예약 알람(Alarm Mode) 기능 및 관련 인터페이스 통합

1. **새로운 전원 제어 행동 '예약 사운드 알람(Alarm Mode)' 전격 도입**
   - 기존의 시스템 종료, 재시작, 절전, 화면 끄기, 로그아웃 외에 시스템에 해를 끼치지 않고 지정한 시각 혹은 주기에 경보음을 울려주는 **'예약 알람'** 모드를 신설하였습니다.
   - React 웹 앱 환경과 Python/Tkinter 데스크톱 환경 모두에 전면 통합되어 양쪽 빌드에서 동일한 메커니즘으로 동작합니다.

2. **반복 챠임벨 및 직관적인 경보 모달 디자인 설계**
   - **데스크톱 (Python)**: 지정 시간 도달 시 핑크/로즈 테마의 경고 창이 화면 중앙 최상단(`-topmost`)에 팝업되어, 사용자가 해제 버튼을 누를 때까지 3.5초 주기로 우아한 멜로디 비프음(`winsound.Beep`)을 무한 루프로 재생합니다.
   - **웹 시뮬레이터 (React)**: 알림 시각이 경과하면 시각화 패널에 귀여운 핑크색 시계 테마의 알람 시뮬레이션 상태가 활성화되고 가상 모달에서 사운드 버저 챠임이 안전하게 재생됩니다.

3. **다국어 자동 번역 지원 및 버그 핫픽스 완료**
   - 다국어 번역 시스템에 예약 알람 번역 매핑을 완비하여, 언어 변경(국문/영문) 시 `KeyError: 'alarm'` 등의 사전 정의 충돌이나 오동작 없이 완벽하게 동작합니다.

---

## [v2.2.0] - 2026-07-08

### 🚀 핵심 패치 사항: AdvancedScheduler 폼 실시간 시각 유효성 피드백(Visual Validation Cues) 도입

1. **동적 경고 피드백 레이블 (Direct In-Form Helper Text) 도입**
   - 스케줄러에서 규칙 생성 및 수정 중 유효하지 않은 매개변수가 입력되었을 때 (이름 누락, 요일 미선택, 주기 입력 오류 등), 기존의 알림 팝업에 더해 **폼 본문 상단에 직관적인 경고 심볼(⚠️)과 빨간색(soft red) 설명 헬퍼 텍스트**가 동적으로 나타납니다.
2. **오류 대상 입력 필드 시각적 강조 (Subtle Red Borders) 적용**
   - 이름 미입력 시 테두리 적색 하이라이트 및 자동 포커싱, 요일 미선택 시 체크 영역 강조, 주기 무효값 입력 시 포커싱 이동을 적용했습니다.
3. **인터랙티브 오류 상시 초기화 (Real-time Reset & Auto-Clearing)**
   - 텍스트 재입력이나 체크박스 선택 시 붉은 테두리가 즉각 사라지는 상시 감시 로직을 결합했습니다.

---

## [v2.1.0] - 2026-07-06

### 🚀 핵심 패치 사항: 스케줄 배포 빌더 실시간 동기화 & 고가독성 상단 고정창 클록 분리

1. **스케줄 공유 배포기 빌더(`schedule_share_builder.py`) 완전 자동화 및 실시간 업데이트**
   - 스케줄 등록/수정/삭제 즉시 `schedule_share_builder.py` 파일이 현재 저장된 최신 예약 스케줄 데이터가 반영된 상태로 자동 생성 및 실시간 수정 처리됩니다.
2. **공유 배포기 생성 위치 '내 문서(My Documents)' 이관 및 폴더 자동 열기 제공**
   - 컴파일 빌드가 완료되는 즉시 생성된 '내 문서' 폴더가 자동으로 활성화(Open Folder)되어 원스톱 복사가 가능합니다.
3. **상단 고정 미니창(콤팩트 위젯) 현재 시간 표시부 2.5배 확대 및 전용 뷰 제공**
   - 볼드 디지털 시계("🕒 HH:MM:SS")로 확대 디자인되었으며 가변 지오메트리를 지원합니다.
4. **트레이 최소화 백그라운드 루프 최적화 & 이미지 렌더링 캐싱**
   - 최소화 시 체크 주기를 5초로 완화하고, 1회 리사이즈 캐싱을 통해 CPU/디스크 I/O를 사실상 0%로 절감했습니다.

---

## [v2.0.0] - 2026-06-28 (MAJOR 릴리즈)

### 🚀 핵심 패치 사항: 네트워크 원격 스케줄 전송/수신 서브시스템 탑재

1. **원격 전송 송신 엔진 (Sender)**: 동일 LAN IP와 9988 포트를 통해 원격지에 예약 규칙을 무선으로 배치.
2. **독립 백그라운드 수신 대기 서비스 (Receiver)**: 소켓 연결을 수락하여 규칙을 자동 수신하고 `power_scheduler_rules.json`에 영구 저장.
3. **소켓 예외 처리 및 멀티스레딩**: 5.0초 타임아웃 및 스레드 분리를 통한 락업 방지.

---

## [v1.1.0] - 2026-06-28

### 🚀 핵심 패치 사항: 스마트 언인스톨러 통합 빌드 프로세스

1. **설치 전 기존 버전 정밀 탐지 및 파일 잠금 해결**
2. **바탕 화면 바로가기, 레지스트리 Run 키, 제어판 명부 클린 언인스톨**
3. **인앱 라이선스 및 약관 동의 고지서 팝업 통합**

---

## [v1.0.0] - 2026-06-20 (MAJOR 최초 릴리즈)

* React UI 프론트엔드와 Python 백그라운드 시스템 트레이 제어 엔진이 결합된 하이브리드 자동 전원 오프 컨트롤러 최초 공식 릴리즈.
* 윈도우 11 Fluent 다크, 모던 그레이, 클래식 베이지 3가지 테마 지원.
* 비프음, SF 신스, 오르골 멜로디 3종 오디오 합성 피드백 지원.
* 타이머 및 스케줄러 기반 전원 제어 지원.
