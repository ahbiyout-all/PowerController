# PowerController 패치 노트 (Patch Notes)

본 문서는 **PowerController**의 릴리즈 패치 및 최신 업데이트 내역을 제공합니다. 
본 프로젝트는 **Semantic Versioning (MAJOR.MINOR.PATCH)** 3단계 규약에 따라 버전과 변경 이력을 투명하게 관리합니다.

---

## [v3.6.3] - 2027-01-01 (전수 자아성찰 Deep Audit · 보안/RBAC/페어링 하드닝 · 스테일 클로저 및 상태 동기화 수정)

### 🔐 1. 서버 보안 · RBAC · 감사 로그 · 페어링 검증 강화
- **TCP `9990` / LAN `pair_confirm` 검증 보강 (`server/lanPairingListener.ts`, `cpp/apps/network_scheduler_main.cpp`)**: 페어링 승인 시 상태(`pending`)·만료 시각·클라이언트 `HWID`/공개키 일치 여부를 엄격히 검증해 재사용/위조 승인 요청 차단.
- **운영자 RBAC 권한·세션 보호 (`server/operatorAuth.ts`, `server/fleetSecurityRoutes.ts`, `server/fleetRosterRoutes.ts`, `server/fleetRulesRoutes.ts`, `src/components/fleet/FleetOperatorAuthDrawer.tsx`)**:
  - 마지막 남은 `admin` 계정의 강등 차단 및 계정 수정(`upsertUser`) 시 기존 세션 즉시 무효화(클라이언트 본인 계정 변경 시 자동 로그아웃).
  - 계정 변경 감사 로그 기록 시 변경 전 호출자(`actor`) 정보를 먼저 확보하여 기록 왜곡 방지.
  - 조회 전용 엔드포인트(`POST /api/fleet/rules`, `POST /api/fleet/poll`)에 `viewer` 역할 검증 추가 및 프런트엔드 Bearer 헤더 전송 통일(`DesktopNetworkSchedulerWindow.tsx`, `useFleetRemoteActions.ts`).
- **CSV 수식 인젝션 방어 (`server/auditLog.ts`)**: 감사 로그 CSV 내보내기 시 `=`, `+`, `-`, `@`, `\t`, `\r` 시작 셀을 안전하게 이스케이프하여 스프레드시트 수식 실행 차단.

### 🛠️ 2. 타이머 · 설정 · 호스트 동기화 · UI 안정성 수정
- **WebView2 호스트 이벤트 & 오버레이 스테일 클로저 제거 (`src/hooks/useDesktopHostSync.ts`, `src/components/WebSimulatorOverlay.tsx`, `src/components/StartupTodayTasksModal.tsx`)**: `useEffect` 내 콜백/상태를 ref로 최신화해 역할 전환 후에도 최신 상태와 핸들러가 실행되도록 수정.
- **사운드 미리듣기 볼륨 오염 방지 (`src/components/DesktopSettingsModal.tsx`)**: `playDraftSoundEffect`에서 전역 `soundEngine.setVolume()` 임시 변경 대신 `soundEngine.previewPlay()`를 사용하도록 일원화하고, 비동기 설정 항목(`networkReceive`/`autoStart`) 저장 성공 직후 `baselineRef`를 갱신해 부분 실패 후 재저장 시 중복 호출 방지.
- **불필요한 리렌더 & 일시정지/타이머/ID 충돌 수정 (`src/hooks/useDesktopController.ts`, `src/components/WebTimerControlTab.tsx`, `server/fleetRosterRoutes.ts`, `src/components/FavoritesManager.tsx`, `src/components/scheduler/ScheduleExceptionsCard.tsx`, `src/components/DesktopSchedulerHistoryTabs.tsx`)**:
  - `useDesktopController`의 `isSelf` 상태 동기화 시 실제 변경이 없을 때 기존 배열 참조를 반환해 매초 불필요한 전체 관제 목록 리렌더 제거.
  - `POST /api/fleet/host`에서 동일 `HWID`가 기존 실사용 IP 행에 병합될 때 최신 온라인 프로브 텔레메트리(`latencyMs`, `rulesCount`, 타이머 상태, `lastAck`)를 보존하도록 수정.
  - 웹 타이머 일시정지 시 남은 시간 표시 수정, `nowDate.getTime()` 일관 사용, 고유 규칙 ID 생성(`generateUniqueRuleId`), `localStorage.setItem` `try/catch` 보호(`DesktopSettingsTab.tsx`, `DesktopOverlays.tsx`), 복사 피드백 타이머 언마운트 정리(`WebLogsTab.tsx`, `CommercialLicenseModal.tsx`, `FleetCommandRail.tsx`, `DesktopSchedulerHistoryTabs.tsx`) 반영.
- **검증 결과**: `npm test` **122/122** (`tests/unit.test.ts` **110/110** + `tests/backupHelpers.test.ts` **12/12**), `npm run test:api` **8/8**, C++20 `-Wall -Wextra -Werror` **13/13** 통과.

---

## [v3.6.2] - 2026-12-29 (한글 호스트명 UTF-8 깨짐 복구 · 가상 어댑터 필터링 및 실사용 LAN 대역 단일화)

### 🔤 1. Windows 한글 호스트명 깨짐(`◆x◆-123`) 근본 수정 (`TS-48-01`, `testUtf8AndActiveLanFiltering`)
- **Unicode Wide API 직접 조회 및 UTF-8 정규화 (`cpp/include/pc_v3/crypto_v3.hpp`, `cpp/src/crypto_v3.cpp`, `cpp/src/net_v3_transport.cpp`)**:
  - Windows 로케일(CP949) 바이트가 포함된 `::gethostname()`/`::getnameinfo()` 대신 `GetComputerNameExW`/`GetComputerNameW`/`GetNameInfoW` → `WideCharToMultiByte(CP_UTF8)`로 직접 UTF-8 변환하도록 교체.
  - `isValidUtf8`, `containsUtf8ReplacementChar`, `normalizeToUtf8`를 추가해 Windows `CP_ACP` → UTF-8 복구 및 `jsonEscape` 직전 UTF-8 정규화를 수행하여 `U+FFFD`(`◆`) 치환 문자 송출을 원천 차단.
- **정상 한글 호스트명 손상 덮어쓰기 방지 (`server/networkUtils.ts`, `cpp/apps/network_scheduler_main.cpp`, `server/lanBeaconListener.ts`, `server/lanSessionListener.ts`, `server/fleetDiscoveryRoutes.ts`, `server/fleetRosterRoutes.ts`, `server/fleetDispatchRoutes.ts`, `server.ts`)**:
  - `choosePreferredHostname` / `mergeHostnameField`를 도입해 이미 저장된 정상 한글 호스트명을 손상 문자열(`\uFFFD`)이나 원시 IP 문자열이 덮어쓰지 않도록 보호하고, 정상 한글 호스트명이 수신되면 기존 손상 기록을 즉시 복구.

### 🌐 2. 가상/루프백 어댑터 제외 및 실사용 물리 LAN IP 단일 관제
- **가상 NIC 필터링 & 기본 게이트웨이 물리 NIC 우선 선택 (`cpp/src/net_v3_transport.cpp`, `server/lanTransport.ts`)**:
  - Windows `GetAdaptersAddresses(..., GAA_FLAG_INCLUDE_GATEWAYS)` 및 Linux `/proc/net/route` 기본 게이트웨이를 조회해 `vEthernet`, `WSL`, `Hyper-V`, `VirtualBox Host-Only`, `VMware VMnet`, `Docker`, `veth`, `Tailscale`, `ZeroTier`, `Loopback`, 터널 어댑터를 필터링하고 게이트웨이가 연결된 실사용 물리 NIC(예: `192.168.219.105`)를 우선 선택·브로드캐스트.
- **동일 PC(HWID) 다중 IP 중복 등록 차단 및 세션 라우팅 (`cpp/apps/power_controller_main.cpp`, `cpp/apps/network_scheduler_main.cpp`, `cpp/src/net_v3_transport.cpp`, `server/lanListeners.ts`, `server/fleetDiscoveryRoutes.ts`, `server/fleetRosterRoutes.ts`, `server.ts`)**:
  - 동일 PC 자동 비콘이 불필요한 `127.0.0.1` 중복 행을 만들지 않도록 활성 물리 LAN IP 우선 송신으로 전환.
  - 비콘·세션(`session_auth`/`reported_ip`)·LAN 탐지·폴링·로스터 디스크 로드 전 경로에서 동일 `HWID`가 여러 가상 IP(`127.0.0.1`, `172.27.x`, `172.28.x`, `192.168.56.x`)로 분산 등록되지 않고 가장 점수가 높은 실사용 LAN IP 1행으로 즉시 병합(`absorbDuplicateHwidEntries`, `deduplicateRosterByHwid`)되도록 개선.
- **검증 확장**: `TS-48-01` 및 `testUtf8AndActiveLanFiltering` 추가(`npm test` **102/102** [`unit 91 + backupHelpers 11`], `npm run test:api` **6/6**, C++20 `-Wall -Wextra -Werror` **13/13** 통과).

---

## [v3.6.1] - 2026-12-29 (전수 자아성찰 Deep Audit · Win32 MSVC 컴파일 수정 · 데스크탑 시계/정시 예약 실시간 동기화 · 마스터 키 보호 UI · 9대 DLL 문서 일원화)

### 🔧 1. C++20 Win32 빌드 & 데스크탑 상단 알람 시계 실시간 동기화 (`TS-47-01`)
- **MSVC C2672 / MinGW `std::min` 타입 불일치 수정 (`cpp/src/win32_webview2_host.cpp`)**: `paintDesktopClockOverlay`의 `std::min(int, LONG)` 호출에서 Visual Studio 2026(MSVC) 및 MinGW C++20 빌드가 실패하던 문제를 `static_cast<int>(sz.cx)`로 수정하고, 헤더 주석의 `12-DLL` 표기를 `9-DLL`로 정합화.
- **타이머 상태 → OS 데스크탑 시계 즉시 반영 (`cpp/apps/power_controller_main.cpp`)**: `sync_timer_state` RPC 수신 시 `host.desktopClockSnapshot()`의 `timer_running`, `timer_paused`, `remaining_seconds`, `active_mode`를 즉시 갱신하고 `host.updateDesktopClock(clk)`를 호출해 WebView2 타이머 시작/일시정지/취소 변경이 데스크탑 최상단 오버레이에 지체 없이 반영되도록 개선.

### ⏱️ 2. 웹·데스크톱 타이머, 정시 예약, 스케줄 & UX 결함 수정
- **Web 대기(`idle`) 정시 예약 실시간 카운트다운·리셋 수정 (`src/hooks/useWebTimerController.ts`)**: `computeScheduleCountdownSeconds` 헬퍼를 도입해 `schedule` 모드 대기 상태에서도 목표 시각까지의 남은 초가 15초 주기로 실시간 재계산되고, `handleResetTimer()`가 `schedule` 모드에서 잘못된 수동 분×60 값 대신 정시 예약 목표까지의 초로 정확히 복원되도록 수정.
- **웹 알람 시계 규칙 연동 & 일시정지/빈 제목/클립보드 보완**: `App.tsx`에서 `TopRightAlarmClock`에 `rules`를 정상 전달해 다음 예약 알람 시각을 표시하고, `useWebTimerController.ts`/`useDesktopTimerState.ts`의 일시정지 중 프리셋 반영, 브라우저 웹 미리보기 `localStorage` 영속화, `SchedulerRuleForm.tsx`/`DesktopSchedulerHistoryTabs.tsx` 요일 멀티 선택 필(Pill), 빈 규칙 제목 인라인 검증 및 클립보드 복사 실패 안내 토스트를 일괄 반영.

### 🔐 3. `POWERCONTROLLER_MASTER_KEY` 운영자 확인 UI & 9대 DLL·문서·회귀 테스트 정비
- **웹/데스크톱 시크릿 회전 확인 키 입력 지원 (`server/fleetSecurityRoutes.ts`, `useCommercialSecurity.ts`, `WebSettingsSystemSections.tsx`, `DesktopSettingsModal.tsx`, `DesktopOverlays.tsx`, `DesktopAppView.tsx`)**: 서버에 `POWERCONTROLLER_MASTER_KEY`가 설정된 경우 `GET/POST /api/fleet/security`가 `masterKeyRequired`를 반환하고 상수시간 비교(`constantTimeEquals`)로 검증하며, 브라우저 환경에서 `masterKeyRequired === true`일 때만 운영자 확인 키 입력란을 노출해 403 실패 없이 안전하게 시크릿을 회전할 수 있도록 개선.
- **9대 핵심 DLL·문서 전수 정비 & 회귀 테스트 확장 (`scripts/build_packages.py`, `README.md`, `docs/*`, `tests/unit.test.ts`, `tests/api.test.ts`)**: 패키징 메타데이터(`9 Pure Custom Native Hardware DLLs`) 및 `docs/` 22개 문서 전체를 `v3.6.1`·9대 핵심 DLL·실제 테스트 기준(`npm test` **101/101** [`unit 90 + backupHelpers 11`], `npm run test:api` **6/6**, C++20 `-Wall -Wextra -Werror` **12/12**)으로 일관화하고 `TS-47-01` 및 `TS-08-05` 회귀 테스트를 추가.

---

## [v3.6.0] - 2026-12-29 (C++ RPC/스텁 정리 · 미사용 패키지 제거 · 위젯/폰트 단순화 · 중복 푸터 제거 · 라이선스 고지 보완)

### 🧹 1. 데드 C++ RPC 및 과장된 Eco 밝기 문구 제거
- **미사용/위험 C++ JSON-RPC 핸들러 제거 (`webview2_rpc_router.cpp`, `win32_webview2_host.hpp`, `native_hardware_suite.cpp`, `cpp_v3_test.cpp`)**: `generate_demo_license`, `simulate_replay_test`, `set_always_on_top`, `set_display_brightness`, `set_system_mute` 핸들러와 `setHardwareBrightness` / `setMasterMute` 스텁을 제거하고, `cpp_v3_test`에서 거부 응답(`ok: false`)을 검증하도록 전환.
- **절전(Eco) 모드 동작 투명화 (`useDesktopRulesAndEco.ts`, `DesktopSettingsInfoSections.tsx`)**: 존재하지 않는 OS 모니터 밝기 제어 호출(`set_display_brightness`) 및 "백라이트 절감" 로그 문구를 제거하고, 실제 동작(플로팅 위젯 투명도 하향 · OS 밝기 제어 미포함)만 안내하도록 정리.

### 📦 2. 미사용 npm 패키지 및 중복 UI 경량화
- **미사용 의존성 제거 (`package.json`, `vite.config.ts`)**: 코드베이스에서 참조가 없는 `@google/genai`, `dotenv`, `recharts` 및 `vendor-charts` 청크 분기 규칙을 제거.
- **컴팩트 위젯 스킨 단순화 (5종 → 2종)**: `CompactWidget` 디자인을 `standard`, `minimal_bar` 2종으로 통합(`CompactCyberHudView`, `CompactRetroLedView`, `CompactCleanCardView` 삭제). 구버전 Backup Schema v1 백업의 `cyber`/`cyber_hud`/`retro`/`retro_led`/`minimal`/`clean_card`는 `standard`로, `slim`은 `minimal_bar`로 자동 호환 정규화(`useCompactWidgetPrefs.ts`, `backupSchema.ts`).
- **폰트 선택지 단순화 (14종 → 4종)**: 설정 드롭다운(`WebSettingsSystemSections.tsx`)을 `font-sans`, `font-segoe`, `font-malgun`, `font-mono` 4종으로 간소화하되, `backupSchema.ts`의 `VALID_FONTS` 검증 호환성은 유지.
- **중복 제작자/개발자 푸터 제거**: `WebTimerAuthorFooter.tsx` 및 `DesktopSettingsDeveloperCard.tsx`를 삭제하고 공식 제작자·채널 안내를 설정 모달(`DesktopSettingsInfoSections.tsx`)로 일원화.

### 🔐 3. 라이선스 검증 한계 정직 고지
- **`CommercialLicenseModal.tsx` 안내 보완**: `PCR3` 라이선스 키가 배포 환경 공유 HMAC 비밀키(`POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`) 기반으로 검증되며, PC별로 로컬 비밀키가 개별 생성된 환경에서는 외부 발급 키 검증이 불가하다는 점을 명시.
- **이중 UI 셸 유지 안내**: 브라우저 미리보기 셸(`WebExplorerWindow`)과 데스크톱 표준 UI(`DesktopAppView`)의 분리는 크로스 플랫폼 회귀 방지를 위해 현행 유지.

---

## [v3.5.0] - 2026-12-29 (실효성·보안 감사 기반 대규모 정리 & 경량화 · ±300s 오프라인 LAN 허용 · 9대 핵심 DLL 정예화)

### 🧹 1. 위험·중복·오해 유발 기능 제거 및 보안 강화
- **가짜 클릭-해제 잠금 오버레이 제거 (`DesktopSessionLockOverlay.tsx` 삭제)**: `useDesktopIdleLock.ts` · `useWebSafetyMonitors.ts` · `useDesktopController.ts`의 유휴 자동 잠금을 Windows 네이티브 `lock_workstation`(`Win + L`) RPC에만 연결하고, 웹 미리보기에서는 정직한 안내 알림만 표시하도록 정리.
- **중복 제어 창 제거 (`DesktopDeviceControllerWindow.tsx` 삭제)**: 2단계 확인 절차를 우회할 수 있던 중복 원격 제어 창을 제거하고 단일 관제 경로(`LabNetworkFleetPanel`)로 일원화.
- **미인증 데모 키 발급 및 공격 시뮬레이션 버튼 제거**: `POST /api/license/demo-key` 엔드포인트, `issueCommercialDemoKeyServer`, `issueDemoLicenseKeyRemote`, 및 `CommercialLicenseModal`의 데모 키 발급/공격 시뮬레이션 버튼 3종(`replay`, `downgrade_v2`, `bad_hmac`) 제거.
- **Protocol v3.0 `ReplayGuard` 시계 오차 허용 범위 확대**: 오프라인·NTP 드리프트 LAN PC 환경을 고려해 `±60s` / `120s TTL` → **`±300s` / `600s TTL`**로 완화(`protocolV3.ts`, `crypto_v3.hpp/.cpp`, `useCommercialSecurity.ts`).

### 🗂️ 2. 레거시 코드·패키징 부채 제거
- **레거시 Python/Tkinter 스택 제거**: `main.py`, `network_scheduler.py`, `ui_modern.py`, `native_bridge.py`, `installer.py`, `schedule_share_builder.py`, `build.bat`, `version_*.txt` 제거 및 CI `py_compile` 대상을 `scripts/` 유틸리티로 정리.
- **스크립트 생성기 & 하드코딩 공유 창 제거**: `PackagerGuide.tsx`, `src/utils/scriptGenerators.ts`, `src/utils/scripts/*`, `tests/scriptGenerators.test.ts`, `DesktopSharedScheduleWindow.tsx` 제거.

### 🪶 3. 경량화 및 정직한 UX 개선
- **저가치 컴포넌트 제거 & 시뮬레이터 단순화**: `SmartAdvisorModal.tsx`, `CommandCopier.tsx`, `BatteryHistoryChart.tsx`, `PowerSimulator.tsx` 제거 및 `WebSimulatorOverlay.tsx`를 가벼운 완료 안내 모달로 교체.
- **사운드 엔진 경량화 (`soundEngine.ts`)**: 7종 테마(외부 브랜드 문구 포함)를 `classic` · `urgent` 2종으로 축소하고, 구버전 Schema v1 백업의 기존 테마명은 자동으로 `classic`으로 호환 매핑(`normalizeBackupSoundTheme`).
- **핵심 네이티브 DLL 정예화 (12종 → 9종)**: `DiskFlushNative`, `AudioDimmerNative`, `DisplayDdcNative` 제거 및 `preShutdownSync()`의 `RegFlushKey(HKEY_CURRENT_USER)` 안전 폴백 유지.

---

## [v3.4.0] - 2026-12-28 (데스크탑 상단 OS 독립 알람 시계 오버레이 전환 · C++20 Win32 Topmost Window · Backup Schema v1/프로토콜 v3.0 호환 & 111/111 테스트)

### 🖥️ 1. 알람 시계를 앱 내부에서 OS 데스크탑 상단 독립 오버레이로 전환 (`TS-45`, `TS-46`, `BK-11`)
- **네이티브 Win32 데스크탑 상단 최상위 오버레이 (`cpp/include/pc_v3/win32_webview2_host.hpp`, `cpp/src/win32_webview2_host.cpp`, `cpp/src/webview2_rpc_router.cpp`, `cpp/CMakeLists.txt`, `scripts/build_packages.py`)**:
  - Windows 데스크톱(`PowerController.exe`) 실행 시 알람 시계를 앱 창 내부나 탭 바에 가두지 않고, OS 바탕화면/작업 표시줄 작업 영역(`SPI_GETWORKAREA`) 최상단(`WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED | WS_EX_NOACTIVATE`)에 떠 있는 **독립형 네이티브 Win32 오버레이 창**으로 전환.
  - 메인 창을 최소화하거나 시스템 트레이로 숨겨도 데스크탑 상단에 계속 유지되며, 더블클릭으로 제어 창 복원, 드래그 이동, 우클릭 컨텍스트 메뉴(제어 창 열기·상단 좌/중앙/우 앵커·24시간제·초 표시·숨김) 및 C++20 `steady_clock` 기반 카운트다운/긴급 점멸·GDI 더블버퍼 렌더링을 지원.
- **앱 내부 시계 제거 & WebView2 양방향 동기화 (`DesktopMainUtilityWindow.tsx`, `DesktopOverlays.tsx`, `WebExplorerModals.tsx`, `useDesktopHostSync.ts`, `useWebRuntimeSync.ts`, `useDesktopController.ts`, `App.tsx`)**:
  - 데스크톱 상단 유틸리티 탭 바(`DesktopMainUtilityWindow.tsx`)의 앱 내부 시계 컴포넌트를 제거하고, WebView2 네이티브 호스트 환경에서는 DOM 오버레이를 숨겨 네이티브 Win32 데스크탑 상단 오버레이만 단일 표시(일반 브라우저 미리보기에서는 화면 최상단 `top-2` 기준 표시).
  - `sync_desktop_clock` / `get_desktop_clock` JSON-RPC 및 `desktop_clock_action` 이벤트를 연결해 위치·크기·투명도·12/24시간·카운트다운·다음 예약 알람 시각을 실시간 동기화.
- **정확한 다음 예약 시각 계산 & 기본값 갱신 (`src/utils/alarmClockHelpers.ts`, `AlarmClockOptionsCard.tsx`, `DesktopSettingsModal.tsx`, `TopRightAlarmClock.tsx`)**:
  - 기본 배치를 `'top-center'` + `'desktop-top'`으로 승격하고 레거시 `'docked'` 저장값을 자동 호환 마이그레이션하여 **Backup Schema v1** 및 **Commercial Protocol v3.0** 100% 호환 유지.
  - `computeNextAlarmForDesktopClock`가 웹(`PowerSchedule`)과 데스크톱(`ScheduleRuleItem`: `enabled`, `name`, 한/영 요일) 규칙을 모두 정확히 계산하도록 보완.
- **버전 관리 & 검증**: `package.json` `3.4.0` SSOT 기준 전 스택 동기화 완료(`scripts/sync_version.py`), `npm test` **111/111**(`unit.test.ts` **89/89**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **11/11**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **12/12** 통과. *(Win32 GDI 오버레이 시각/창 동작은 Windows 빌드 환경에서 구동 확인 권장.)*

---

## [v3.3.3] - 2026-12-28 (전수 자아성찰 Deep Audit · 매니페스트 검증·다운로드 오류 처리·모달 스택·C++20 정리/UAC 수정·docs 버전 일원화 & 108/108 테스트)

### 🛡️ 1. 매니페스트 검증 · 자동 업데이트 UI · 모달 스택 안정화 (`TS-43`, `TS-44`)
- **매니페스트 검증 & 오류 분류 체계 (`src/utils/updateHelpers.ts`, `src/hooks/useGitHubReleaseCheck.ts`)**:
  - `validateReleaseManifest`로 draft 릴리스·비정상 SemVer 태그·비신뢰 다운로드 URL·손상 SHA-256을 사전 차단하고, `PowerNetworkScheduler_Setup_` 및 `PowerNetScheduler_Setup_` 양측 별칭의 해시 교차 오염을 차단.
  - `AbortController`(12초 타임아웃)·동시 확인 방지(`inFlightRef`)·`UPDATE_STATUS_SYNC_EVENT` 라이브 상태 브로드캐스트·`formatHttpUpdateError`/`classifyUpdateError` 한/영 원인·힌트 분류 추가.
- **웹·데스크톱 설정/업데이트 모달 수정 (`WebSettingsModal.tsx`, `WebSettingsSystemSections.tsx`, `useWebAppPreferences.ts`, `useDesktopController.ts`, `DesktopAppView.tsx`, `DesktopOverlays.tsx`, `App.tsx`)**:
  - `WebSettingsModal` 섹션 9에 실시간 확인 중 스피너·새 버전 배지·`checkError` 오류 카드·`manifestWarning` 안내 배너 추가, `Escape` 캡처 격리(`data-modal-layer="update"`) 및 미저장 변경 없음 시 설정창 자동 닫기 적용.
  - 데스크톱에서 누락되던 `checkError`/`manifestWarning`을 `UpdateModal`까지 완전 전달.
- **자아성찰(Deep Audit) 추가 결함 수정 (`UpdateModal.tsx`, `UpdateModalSections.tsx`, `GitHubUpdateBanner.tsx`, `cppWebViewBridge.ts`, `cpp/src/self_updater.cpp`)**:
  - `assetMissing: true` 시 죽은 404 다운로드 URL을 합성하던 결함 차단, 진행률(`percent`/바이트) 클램핑, 클립보드 복사 `catch` 및 타이머 정리, `UpdateProgressPanel` 오류/완료 메시지 중복 출력 제거.
  - `GitHubUpdateBanner` `GitHub ➔` 링크 `isSafeGitHubHtmlUrl` 검증, `cppWebViewBridge` `{ ...params, id, method }` 키 보호.
  - `cpp/src/self_updater.cpp` 다운로드/플러시 실패 시 부분 파일 즉시 삭제(`failAndCleanup`), PID·타임스탬프 고유 쓰기 프로브 파일명, `ShellExecuteExW` 폴백 취소 시 이중 UAC 프롬프트 방지.
- **문서·버전 관리 & 검증**: `docs/` 하위 13개 기술 가이드의 잔류 `v3.2.1` 표기를 `v3.3.3`으로 일괄 정합화하고 `package.json` `3.3.3` SSOT 기준 전 스택 동기화 완료(`npm test` **108/108**, `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10**).

---

## [v3.3.2] - 2026-12-28 (자동 업데이트 Win10 TLS 1.3·프록시 우회·쓰기 가능성 검증·S3 폴백 호스트·릴리스 확인 오류 UI 노출 & 106/106 테스트)

### 🔧 1. 자동 업데이트(Self-Updater) Windows 환경 추가 근본 결함 수정 (`TS-42-02`)
- **Windows 10 TLS 1.3 강제 지정 제거 & `NO_PROXY` 자동 재시도 (`cpp/src/self_updater.cpp`)**:
  - `WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | 0x00002000` 강제 설정으로 인해 일부 Windows 10 Schannel 환경에서 `ERROR_WINHTTP_SECURE_FAILURE (12175)`로 중단되던 결함을 수정해 OS 기본 TLS 협상을 우선 사용하고, 오류 시에만 TLS 1.2 핀 재시도를 수행.
  - 시스템 WPAD/프록시 오작동·연결 실패 시 `WINHTTP_ACCESS_TYPE_NO_PROXY` 우회 재시도를 추가하고, `ERROR_WINHTTP_AUTO_PROXY_SERVICE_ERROR`/`AUTODETECTION_FAILED` 진단 라벨을 보강.
- **GitHub 레거시 S3 리다이렉트 호스트 허용·실제 쓰기 가능성 프로브·실행 오류 힌트 (`cpp/src/self_updater.cpp`)**:
  - `isTrustedReleaseUrl`에서 임의의 `*.s3.amazonaws.com`은 계속 차단하되 `github-production-release-asset-<hex>.s3.amazonaws.com`만 정밀 허용.
  - `updates_dir`가 이미 존재하는 읽기 전용 폴더(예: `Program Files` 하위)여도 `isWritableDirectory` 프로브로 즉시 감지해 `%TEMP%\PowerController_Updates`로 폴백하며, `ShellExecuteExW` 실패 시 `ERROR_ACCESS_DENIED`/`ERROR_FILE_NOT_FOUND`/`ERROR_BAD_EXE_FORMAT` 원인 라벨 추가.
- **업데이트 확인 실패 숨김 결함 수정 (`src/hooks/useGitHubReleaseCheck.ts`, `src/components/update/UpdateModal.tsx`, `src/components/GitHubUpdateBanner.tsx`)**:
  - GitHub 릴리스 확인 실패(HTTP 404 비공개/미배포 저장소, 네트워크/프록시 차단 등) 시 `"최신 상태"`로 오표시하던 문제를 수정해 `checkError` 배지 및 상세 원인 배너를 표시.
- **버전 관리 & 검증**: `package.json` `3.3.2` SSOT 기준 전 스택 동기화 완료(`scripts/sync_version.py` 멱등성 통과), `npm test` **106/106**(`unit.test.ts` **85/85**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **10/10**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과. *(실제 Windows 빌드 재컴파일 및 GitHub Release 공개 자산 업로드 필요.)*

---

## [v3.3.1] - 2026-12-27 (자동 업데이트 실패 근본 원인 수정 · 전수 자아성찰 Deep Audit · GitHub 릴리스 SHA-256 검증 해시 자동화 & 105/105 테스트)

### 🔧 1. 자동 업데이트(Self-Updater) 근본 결함 수정 & 보안 강화 (`TS-42`)
- **서명된 GitHub CDN 리다이렉트 URL 차단 결함 수정 (`cpp/src/self_updater.cpp`)**:
  - `SelfUpdater::isTrustedReleaseUrl`이 URL 전체에서 `&` 문자를 무조건 거부하던 결함(실제 `release-assets.githubusercontent.com`/`objects.githubusercontent.com` 서명 URL의 `?sp=r&sv=...&sig=...` 쿼리 파라미터 차단)을 수정해, **권한/경로 영역의 `&`·`..`·`#`는 계속 차단**하고 쿼리 스트링(`?` 이후)의 `&`만 허용.
  - 서명된 GitHub CDN URL 길이 제한을 `1024` → `4096`자로 상향하고, `parseReleaseApiJson`이 `"assets"` 배열 내부에서만 `"browser_download_url"`을 스캔하고 쿼리/프래그먼트를 제거해 파일명을 추출하도록 보강.
- **WinHTTP 프록시 · TLS 1.2/1.3 · 수동 리다이렉트 · 오류 코드 진단 보강 (`cpp/src/self_updater.cpp`, `cpp/src/win32_webview2_host.cpp`)**:
  - `WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY`(실패 시 `DEFAULT_PROXY` 폴백), TLS 1.2/1.3 명시, `WINHTTP_OPTION_REDIRECT_POLICY_NEVER` 기반 6홉 수동 리다이렉트(홉 0에서만 `Accept` 헤더 교체 전송), 0바이트 응답 거부 및 WinHTTP 오류 코드/라벨 반환.
  - 트레이 수동 업데이트 확인 실패 알림에 실제 `rel.error_message`를 표시.
- **백그라운드 스레드 COM STA 초기화 · 임시 폴더 폴백 · 파일 락 재시도 · 오류 UI 수정 (`cpp/src/self_updater.cpp`, `src/components/update/UpdateModal.tsx`)**:
  - `ShellExecuteExW` 호출 전 `ScopedComSta` RAII 가드로 STA COM 초기화, `IsWindow` 검증 및 `runas` 실패 시 기본 동사 폴백(원본·폴백 Win32 오류 코드 동시 보고).
  - `updates_dir` 생성 실패 시 `%TEMP%\PowerController_Updates` 폴백, `rename` 5회 재시도(백신 파일 락 대응), 실패 시 `.part` 및 검증 실패 파일 자동 삭제, `UpdateModal`에서 `stage === 'error'` 수신 시 스피너로 되돌아가지 않고 오류 상태로 전환.
- **듀얼 인스톨러 SHA-256 교차 오염 방지 & GitHub Actions 자동 해시 출력 (`cpp/src/self_updater.cpp`, `src/hooks/useGitHubReleaseCheck.ts`, `.github/workflows/release.yml`)**:
  - `extractSha256FromBody` 및 브라우저 `fetch()` 폴백에서 대상 인스톨러명/접두사 라인과 정확히 매칭되는 해시만 선택(타 앱 해시 상속 금지).
  - `.github/workflows/release.yml` 릴리스 노트 들여쓰기 깨짐을 수정하고, 두 설치 파일의 실제 `sha256sum` 해시를 릴리스 본문에 자동 삽입하도록 개선.
- **버전 관리 & 검증**: `package.json` `3.3.1` SSOT 기준 전 스택 동기화 완료(`scripts/sync_version.py` 멱등성 통과), `npm test` **105/105**(`unit.test.ts` **84/84**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **10/10**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과. *(실제 Windows 실기기의 GitHub CDN 다운로드 및 UAC 실행은 Windows 빌드에서 최종 확인 권장.)*

---

## [v3.3.0] - 2026-12-27 (네트워크·디스크 유휴 가드 추가 · OS 실시간 I/O 텔레메트리 · Backup Schema v1/프로토콜 v3.0 호환 & 104/104 테스트)

### 🛡️ 1. 네트워크·디스크 유휴 가드 (Web & Desktop 통합)
- **실측 OS 네트워크·디스크 I/O 텔레메트리 (`server/systemStatus.ts`, `cpp/include/pc_v3/system_telemetry.hpp`, `cpp/src/system_telemetry.cpp`, `cpp/src/webview2_rpc_router.cpp`, `src/hooks/useSystemTelemetry.ts`)**:
  - Express `/api/system-status`(`netIoKBps?`, `diskIoKBps?`)와 C++20 WebView2 JSON-RPC(`get_system_telemetry` -> `net_io_kbps`, `disk_io_kbps`)에서 Linux(`/proc/net/dev`, `/proc/diskstats`) 및 Windows(`GetIfTable`, `IOCTL_DISK_PERFORMANCE`) 실측 I/O 처리량을 계산하여 제공 (가짜/목업 데이터 0%, OS 계측 불가 시 생략/`-1.0` 반환).
- **스마트 사전 종료 가드 확장 & Fail-Open 안전 설계 (`src/utils/preShutdownGuards.ts`, `usePreShutdownGuards.ts`, `useWebTimerController.ts`, `useDesktopTimerState.ts`)**:
  - `PreShutdownGuardConfig`에 선택 필드 `networkGuardEnabled`(기본 `false`), `networkThresholdKBps`(기본 `500`, `50..100000 KB/s`), `diskGuardEnabled`(기본 `false`), `diskThresholdKBps`(기본 `1024`, `100..500000 KB/s`)를 추가해 **Backup Schema v1** 및 **Commercial Protocol v3.0**과 100% 하위 호환 유지.
  - `formatIoRate`, 한/영 자동 연기 사유 요약(`NET`/`네트워크`, `Disk`/`디스크`), OS I/O 계측 불가 시 Fail-Open(`networkBusy = false`, `diskBusy = false`) 적용 및 웹·데스크톱 타이머 만료·반복 스케줄 트리거 전 경로 연동.
- **웹·데스크톱 가드 설정 카드 확장 (`src/components/timer/PreShutdownGuardCard.tsx`)**:
  - `Wifi`/`HardDrive` 아이콘 섹션, 실시간 처리량 수치 표시(계측 불가 시 `--`), 범위 슬라이더 및 원클릭 프리셋(`NET`: 100 KB/s~10 MB/s, `DISK`: 512 KB/s~50 MB/s)을 웹(`WebTimerControlTab`)과 데스크톱(`DesktopControlTab`)에 동시 반영.
- **버전 관리 & 검증**: `package.json` `3.3.0` SSOT 기준 전 스택 동기화 완료(`scripts/sync_version.py` 멱등성 통과), `npm test` **104/104**(`unit.test.ts` **83/83**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **10/10**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과.

---

## [v3.2.1] - 2026-12-27 (전수 자아성찰 Deep Audit · 12대 결함 수정 · WebSocket/UTF-16/스케줄러 보안·안정성 보강 & 102/102 테스트)

### 🛡️ 1. 1차·2차 자아성찰(Self-Reflection & Deep Audit) 결함 수정 (`TS-40`)
- **원격 `clear` 규칙 캐시 · 커스텀 포트 보존 (`cpp/apps/network_scheduler_main.cpp`)**:
  - `upsert_fleet_host`에서 `port` 생략 시 기존 커스텀 포트를 `9988`로 덮어쓰지 않고 보존(`rec.port > 0 ? rec.port : 9988`).
  - `dispatch_fleet_batch`에서 `ack_has_rules_count`를 추적해 `ack_plain_json`이 비어 있지 않아도 `kind == "clear"` 시 `rules_count = 0` 및 `cached_rules_by_ip[item.ip] = "[]"`가 항상 반영되도록 수정.
- **스케줄러 중복 실행 방지 · 재정렬 안전성 · 취소 가능 알림 모달 (`cpp/apps/power_controller_main.cpp`, `cpp/include/pc_v3/win32_webview2_host.hpp`, `cpp/src/win32_webview2_host.cpp`)**:
  - `scheduler_thread`의 `rkey`에서 배열 인덱스(`idx`)를 제거하고 패스별 중복 순번(`seen_in_pass` / `dup_ord`)만 부여해 규칙 재정렬 시 이중 실행과 동일 ID 중복 규칙 누락을 동시에 방지.
  - `showRuleNotificationModal30s`에 `allow_cancel_shutdown` 옵션을 추가해 종료/재시작 규칙 및 `headless_timer_action` 실행 전 `Cancel Action`(`shutdown /a`) / `Confirm (Close)` 안내 및 취소 버튼 제공 (`Windows 실기기 GUI 최종 확인 권장`).
- **UTF-16 유니코드 이스케이프 · 서로게이트 페어 · 잘못된 서로게이트 정제 (`cpp/src/crypto_v3.cpp`, `cpp/tests/cpp_v3_test.cpp`)**:
  - `jsonExtractString`에 `\uXXXX` 디코딩 및 UTF-16 서로게이트 페어 UTF-8 변환을 구현하고, 짝이 맞지 않는 단독 High/Low 서로게이트는 잘못된 UTF-8 바이트 대신 `U+FFFD`(`\xEF\xBF\xBD`)로 정규화.
- **WebSocket RFC 6455 프레이밍·버퍼·제어 프레임 방어 (`server/wsUpgrade.ts`)**:
  - 조각난 TCP 청크 버퍼링, 연속 프레임 루프 파싱, 16/64비트 페이로드 길이 지원, `MAX_PENDING_BYTES`(1 MB) 상한 및 `opcode >= 0x08 && len >= 126` 초대형 제어 프레임 즉시 종료 가드 추가.
- **프런트엔드 설정 dirty 오탐지 · CSV 롤백 · `App.tsx` 슬림화 (`src/hooks/useWebSettingsDraft.ts`, `src/hooks/useFleetRosterActions.ts`, `src/hooks/useWebRuntimeSync.ts`, `src/App.tsx`)**:
  - `hostAuthToken` 초안 기준값을 `''`로 맞춰 미변경 상태에서 저장 버튼이 활성화되던 오탐지 수정.
  - C++ CSV 임포트 시 기존 로스터/`is_self`/커스텀 포트를 보존하고 부분 실패 시 이전 상태로 롤백.
  - `useWebRuntimeSync.ts` 분리로 `App.tsx`를 `614`라인으로 슬림화(`TS-27-01` 통과) 및 `TS-23-02`·`TS-19-03`·`TS-40-01` 검증 갱신.
- **버전 관리 & 검증**: `package.json` `3.2.1` SSOT 기준 전 스택 동기화(`scripts/sync_version.py` 멱등성 통과), `APP_RELEASE_DATE = '2026-12-27'`, `npm test` **102/102**(`unit.test.ts` **82/82**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **9/9**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과.

---

## [v3.2.0] - 2026-12-24 (스마트 사전 종료 가드 · 실측 CPU/프로세스 자동 연기 & 연장 액션 · Backup Schema v1 확장 · 98/98 테스트)

### 🛡️ 1. 스마트 사전 종료 가드 & 자동 연기 안전 자동화 (Web & Desktop 통합)
- **실측 OS 활성 프로세스 텔레메트리 (`server/systemStatus.ts`, `cpp/src/system_telemetry.cpp`, `cpp/src/webview2_rpc_router.cpp`, `useSystemTelemetry.ts`)**:
  - Windows `CreateToolhelp32Snapshot` / `tasklist` 및 POSIX `/proc` / `ps` 실측 활성 프로세스 목록(`activeProcesses`, 최대 120개 중복 제거)을 WebView2 JSON-RPC(`get_system_telemetry` -> `active_processes`)와 `/api/system-status`에 통합 (가짜/목업 데이터 0%).
- **사전 종료 가드 엔진 & 설정 카드 (`src/utils/preShutdownGuards.ts`, `usePreShutdownGuards.ts`, `PreShutdownGuardCard.tsx`)**:
  - CPU 점유율 임계치(`10..95%`), 보호 대상 프로세스 목록(칩 입력 + 실시간 실행 프로세스 빠른 선택기, `.exe`/부분 토큰 정규화 매칭), 자동 연기 시간(`1..60분`), 최대 자동 연기 횟수(`0..10회`) 설정 및 `localStorage`(`power_pre_shutdown_guards_v1`) 교차 동기화.
  - 비파괴 `alarm`/`screenoff` 모드는 가드 예외 처리하며, 백업 Schema v1(`preShutdownGuards` 선택 필드) 및 `BK-08` 왕복 복원까지 지원.
- **자동 연기 배너 · 10초 오버레이 경고 · 웹/데스크톱 타이머·스케줄 가드 (`AutoDeferAlertBanner.tsx`, `FinalWarningOverlay.tsx`, `useWebTimerController.ts`, `useDesktopTimerState.ts`, `useDesktopRulesAndEco.ts`)**:
  - 카운트다운 0초 도달 또는 반복 스케줄 규칙 발동 시 가드 조건 충족 및 연기 횟수 잔여 시 자동 연기(`+autoDeferMinutes`, 최대 횟수 소진 시 무한 연기 방지 후 정상 집행).
  - 최종 10초 경고 오버레이(`FinalWarningOverlay`) 내 무장 가드 경고 배너 표시 및 자동 연기 직후 `+5m`/`+10m`/`+15m` 수동 연장 · `지금 실행(Run Now)` 수동 오버라이드 · `취소(Cancel)` 배너 제공.
- **버전 관리 & 검증**: `package.json` `3.2.0` SSOT 기준 전 스택 동기화 완료, `npm test` **98/98**(`unit.test.ts` **79/79**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **8/8**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과.

---

## [v3.1.0] - 2026-12-23 (커스텀 빠른 프리셋 · 주간 스케줄 타임라인/충돌 뷰 · 관제 그룹/태그/지연시간 배지 · 마이크로 인터랙션 · 14차 자아성찰 감사 & 95/95 테스트)

### ✨ 1. 3대 핵심 신규 기능 (Backup Schema v1 & Commercial Protocol v3.0 100% 호환)
- **사용자 정의 커스텀 빠른 프리셋 & 라벨 (`src/utils/quickPresets.ts`, `CustomQuickPresetModal.tsx`, `WebTimerSubToolsPanel.tsx`, `DesktopTimeInputsPanel.tsx`, `CompactControlSections.tsx`)**:
  - `휴식(Quick Breaks)`/`퇴근·교대(Shift Endings)`/`점검(Maintenance)` 카테고리와 동작 방식(`즉시 지정`/`+시간 추가`), 라벨 이름을 갖는 커스텀 프리셋을 최대 24개까지 저장·삭제(`power_ctrl_custom_presets_v1`)하고 웹·데스크톱·컴팩트 위젯 드롭다운과 퀵 칩 바에 실시간 교차 동기화.
- **주간 스케줄 타임라인 & 충돌 감지 뷰 (`src/utils/scheduleTimeline.ts`, `WeeklyScheduleTimeline.tsx`, `AdvancedScheduler.tsx`, `DesktopSchedulerHistoryTabs.tsx`)**:
  - 웹·데스크톱 스케줄러에 `목록(List) / 타임라인(Timeline)` 토글을 추가하고 월~일 7일 × 24시간 시각 격자, 현재 시각 기준선, 모드별 색상 마커, 동일 분 `동시 실행(Stacked)`·`전원 충돌(Power Conflict)`·15분 이내 `근접 주의(Near <15m)` 충돌 클러스터 및 실행 순서 안내 제공.
- **관제 호스트 그룹 요약 · 태그 필터 · 실시간 지연시간 배지 (`server/fleetRosterRoutes.ts`, `src/utils/fleetRosterUtils.ts`, `FleetGroupSummaryStrip.tsx`, `FleetHostMatrix.tsx`, `FleetAddHostDrawer.tsx`)**:
  - 호스트별 최대 8개 태그(`tags`)를 백엔드·CSV(`;` 구분)·실시간 텔레메트리(비콘/세션/디스패치/스캔/폴링) 전반에 보존하고 `POST /api/fleet/host/meta` 일괄 그룹/태그 지정 API 신설.
  - 상단 클릭형 그룹 요약 스트립(온라인 수·평균 응답 지연)·태그 필터 칩·선택 PC 일괄 분류 바와 좌석 그리드/상세 목록의 색상별 지연시간 배지(`<=25ms` 녹색 / `<=100ms` 황색 / `>100ms` 적색) 추가.

### 🎨 2. 마이크로 인터랙션 & 14차 전수 자아성찰(Deep Audit) 버그 수정
- **모션 접근성 준수 마이크로 인터랙션 (`src/index.css`)**: `@media (prefers-reduced-motion: reduce)`를 준수하는 `.pc-surface-enter`, `.pc-card-lift`, `.pc-status-ping`, `.pc-shimmer-bar` 애니메이션 추가.
- **14차 자아성찰 오류 수정 (`TS-35`~`TS-37`)**:
  - `CustomQuickPresetModal.tsx`: 최소 시간 검증 조건을 오류 안내(최소 1분)와 일치시켜 `totalSeconds < 60`으로 수정.
  - `WeeklyScheduleTimeline.tsx`: 기본 `nowTime`을 `useMemo`로 안정화하고 동일 분에 겹친 이벤트 마커를 수평 분산(`staggerPct`)하여 모든 중복 규칙 클릭 보장.
  - `useFleetRosterActions.ts`: `POST /api/fleet/host/meta` 실패 시 오류 무시 대신 예외 처리 및 로스터 재동기화로 클라이언트·서버 상태 불일치 방지.
  - `useLabNetworkFleet.ts`: 그룹/태그 삭제로 사라진 `groupFilter`·`tagFilter` 자동 `'ALL'` 초기화 가드 추가.
- **버전 관리 & 검증**: `package.json` `3.1.0` SSOT 기준 전 스택 동기화 완료, `npm test` **95/95**(`unit.test.ts` **77/77**, `scriptGenerators.test.ts` **11/11**, `backupHelpers.test.ts` **7/7**), `npm run test:api` **5/5**, C++20 `-Wall -Wextra -Werror` **10/10** 통과.

---

## [v3.0.1] - 2026-12-22 (UX Polish · 원형 진행 링 · 카테고리 프리셋 · 전수 접근성/자아성찰 감사 · SSOT & 92/92 테스트)

### ✨ 1. 5대 핵심 화면 UX 개선 및 위험 동작 안전 가드 강화
- **웹·데스크톱 메인 타이머 (`WebTimerControlTab.tsx`, `DesktopControlTab.tsx`, `App.tsx`)**:
  - EULA 버튼 클릭 시 타이머가 초기화되던 오작동 수정(`onResetTimer()` 호출 제거), `add:` 누적 시간 프리셋 연장(`onAddPresetTime`) 및 실행 중 `+5m`/`+10m` 빠른 연장 버튼 추가.
  - 타이머 입력 상한 `99`시간 확장, 정시 예약 오늘/내일 및 상대 시간 힌트(`getScheduleTargetHint`), 완료 예정 시각(`ETA` / `완료 예정 HH:MM:SS`) 실시간 표시, 정시 예약 빠른 타깃(`+30m`/`+1h`/`18:00`/`23:00`) 및 `Enter` 키 즉시 시작 지원.
- **컴팩트 플로팅 위젯 (`CompactWidget.tsx`)**:
  - 라이트/베이지 테마(`lightDrawer`) 대비 보정, 즉시 실행 2단계 인라인 확인 가드(4초 자동 해제), `0–99`시간 입력, `Enter` 키 시작 및 실행 중 `+5m`/`+10m`/`+30m` 연장 프리셋 지원.
  - 슬림 바(`minimal_bar`) 일시정지 상태에서 재생 버튼 클릭 시 초기화 대신 재개(`handleResumeTimer`)되도록 `resolveCompactPrimaryAction` 수정 및 진행 바·ETA 표시 추가.
- **고급 스케줄 규칙 편집기 & 동작 기록 (`AdvancedScheduler.tsx`, `DesktopSchedulerHistoryTabs.tsx`)**:
  - 일회성(`once`) 날짜 선택기(`<input type="date">`), 활성/다음 실행 요약 바, 삭제/파괴적 테스트 2클릭 인라인 확인, `Escape` 취소 및 규칙 검색·상태 필터(`전체/활성/꺼짐`)·`모두 켜기/끄기` 일괄 토글 추가.
  - 데스크톱 동작 기록 탭 실시간 키워드 검색 및 클립보드 복사(`복사됨`) 버튼 지원.
- **환경 설정 및 상용 라이선스 모달 (`WebSettingsModal.tsx`, `DesktopSettingsModal.tsx`, `CommercialLicenseModal.tsx`)**:
  - `Escape` 닫기, `role="dialog" aria-modal="true"`, 미저장 변경 배지(`isWebSettingsDirty`), 시크릿 키 표시/숨김 토글, Trial 초기화 2단계 확인 및 ReplayGuard 보안 감사 이벤트 스트림 복사 버튼 추가.
  - `WebSettingsModal`에도 시작 시 자동 업데이트 확인·건너뛴 버전 초기화·업데이트 확인 및 릴리스 노트 열기 연동 추가.
- **50대 관제 타워 (`FleetCommandRail.tsx`, `FleetHostMatrix.tsx`)**:
  - PC 미선택 시 일괄 제어 비활성화, 파괴적 일괄 전원 동작 2단계 확인 배너(5초 자동 해제), ACK 콘솔 복사 및 호스트 테이블 헤더 `표시된 호스트 전체 선택/해제` 체크박스(`onToggleSelectAllVisible`) 실연동.

### 🕒 2. 우측 상단 알람용 시계 위젯 · 상단고정 옵션 정리 · Windows 트레이 한글 UTF-8 보정
- **우측 상단 알람용 시계 (`TopRightAlarmClock.tsx`, `alarmClockHelpers.ts`)**:
  - 데스크톱·웹 기본 우측 상단에 알람 시계 위젯을 기본 탑재하고 설정에서 표시 여부, 위치(우측 상단/하단·좌측 상단/하단), 12/24시간제, 초/날짜/다음 알람 배지, 투명도(`widgetOpacity`)·글자 크기 옵션을 지원.
- **상단고정(Always on Top) 설정 옵션 제외**: 데스크톱 환경설정 모달에서 상단고정 옵션을 제거하고 컴팩트 미니 위젯 전환 동선으로 단순화.
- **Windows 트레이 한글 인코딩 & CI 헤드리스 가드 (`cpp/CMakeLists.txt`, `cpp/src/tray_formatter.cpp`, `cpp/tests/cpp_v3_test.cpp`)**:
  - MSVC `/utf-8` 플래그 및 UTF-16 한글 문자열 정규화로 Windows 시스템 트레이 툴팁·메뉴 한글 깨짐 해소, 헤드리스 Windows CI 러너(모니터 DDC/오디오 장치 부재 환경)에 맞춘 `cpp_v3_test` 가드 반영.

### 🔁 3. 예약 시간 중복 적용 & 사용자 확인 기반 셀프 업데이트 고도화
- **예약 시간 중복 적용 (`AdvancedScheduler.tsx`, `DesktopSchedulerHistoryTabs.tsx`, `power_controller_main.cpp`, `uxHelpers.ts`)**:
  - 동일 `HH:MM` 시각에 여러 규칙(예: 알람 + 종료 등)을 충돌 ID(`generateUniqueRuleId`) 없이 중복 등록·동시 실행할 수 있으며, `sortTriggeredRulesNonDestructiveFirst`로 알람/알림 등 비파괴 동작이 종료/재시작보다 먼저 실행되도록 보장하고 목록에 `중복 시각 N개` 배지 안내 표시.
- **사용자 확인 후 셀프 업데이트 (`updateHelpers.ts`, `GitHubUpdateBanner.tsx`, `DesktopAppView.tsx`, `self_updater.cpp`)**:
  - 시작 시 자동 업데이트 확인(`autoCheckOnStartup`) ON/OFF, 특정 버전 건너뛰기(`skippedVersion`)·초기화, PE/SHA-256 검증 및 명시적 사용자 승인 후에만 인스톨러를 내려받아 실행·재시작.

### 🧱 4. 구조 정리 · 공용 유틸 분리 · SVG 진행 링/프리셋 & 테스트 확장
- **공용 유틸 · 훅 · 위젯 · 설정 · 서버 모듈 분리 (`src/utils/`, `src/hooks/`, `src/components/`, `server/`)**: `uxHelpers.ts`, `alarmClockHelpers.ts`, `updateHelpers.ts`, `quickPresets.ts`, `scriptGenerators.ts`(`scripts/pythonScriptTemplate`, `scripts/innoSetupTemplate`), `backupHelpers.ts`(`backup/backupSchema`, `backup/backupMerge`: 위젯/타이머 설정 포함 Schema v1 호환 확장, 타임스탬프 `HHMMSS` 파일명 내보내기, `mergeBackupObjectLists` 병합·교체·충돌 요약 배너·되돌리기 Undo), `schedulerRuleHelpers.ts`(복제·일괄 제어 헬퍼), `useBackupRestoreSync.ts`, `useCompactWidgetPrefs.ts`, `useCommercialLicenseState.ts`, `useHostCommandExecutor.ts`, `useDesktopHostPrefs.ts`, `useDesktopSoundPrefs.ts`, `useDesktopIdleLock.ts`, `useDesktopHostSync.ts`, `useDesktopTimerState.ts`, `useDesktopRulesAndEco.ts`, `useFleetRealtimeSync.ts`, `useFleetRosterActions.ts`, `useFleetRemoteActions.ts`, `useGitHubReleaseCheck.ts`, `useWebLogsAndNotifications.ts`, `useWebAppPreferences.ts`, `useWebSettingsDraft.ts`, `useWebTimerController.ts`, `DesktopShellLayout.tsx`, `WebExplorerWindow.tsx`, `WebExplorerModals.tsx`, `WebNotificationToast.tsx`, `WebWorkspaceFrame.tsx`, `WebSimulatorOverlay.tsx`, `WebCompactWidgetStage.tsx`, `timer/*`(8종: `CountdownProgressRing`, `QuickPresetCategoryFilter` 포함), `desktop/*`(6종: `DesktopSecondaryWindows`/`DesktopOverlays` 포함), `compact/CompactWidgetDesigns.tsx`, `update/UpdateModalSections.tsx`, `SchedulerRuleForm.tsx`, `SchedulerRuleCard.tsx`, `UpdateModal.tsx`, `CommercialLicenseModal.tsx`, `LicenseTermsModal.tsx`, `SmartAdvisorModal.tsx`, `StartupTodayTasksModal.tsx`, `WebSettingsGeneralSections.tsx`, `WebSettingsSystemSections.tsx`, `DesktopSettingsSoundSection.tsx`, `DesktopSettingsInfoSections.tsx`, `CompactConfigDrawer.tsx`, `CompactControlSections.tsx`, `CompactWidgetShared.ts`, `lanPairingListener.ts`, `lanSessionListener.ts`, `lanBeaconListener.ts`, `fleetDiscoveryRoutes.ts`, `fleetSecurityRoutes.ts`, `fleetRulesRoutes.ts`, `fleetRosterRoutes.ts`, `fleetDispatchRoutes.ts` 분리.
- **원형 SVG 카운트다운 진행 링 & 카테고리별 빠른 프리셋 (`CountdownProgressRing.tsx`, `quickPresets.ts`, `QuickPresetCategoryFilter.tsx`)**:
  - 웹(`WebTimerControlTab`), 데스크톱(`DesktopControlTab`), 컴팩트 플로팅 위젯(`neon_ring` 등 전 디자인)의 카운트다운 주위에 `stroke-dashoffset` 기반 부드러운 원형 SVG 진행 링 애니메이션 및 일시정지/최종 10초 상태 전환 적용 (`TS-32` 검증).
  - 타이머 제어 탭과 컴팩트 위젯 프리셋 드롭다운에 `전체`/`빠른 휴식(Quick Breaks)`/`업무 마무리(Shift Endings)`/`시스템 관리(Maintenance)` 카테고리 필터 추가 (`TS-33` 검증).
- **전 모달·위젯 ARIA 접근성 감사 & 13차 전수 자아성찰(Deep Audit) 오류 수정 (`TS-30`, `TS-31`, `TS-34`)**:
  - 전 모달(`WebSettingsModal`, `DesktopSettingsModal`, `CommercialLicenseModal`, `LicenseTermsModal`, `SmartAdvisorModal`, `StartupTodayTasksModal`, `UpdateModal`)에 `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `Escape` 닫기 및 탭(`role="tablist"`/`tab` + `aria-selected`), 모드 토글(`aria-pressed`), 상태 토스트(`role="status"` `aria-live="polite"`) 접근성 속성 일괄 적용 (`TS-31` 검증).
  - **자아성찰 버그 수정 & `v3.0.1` SSOT 확장**:
    - `useCompactWidgetPrefs.ts` & `CompactConfigDrawer.tsx`: `COMPACT_PREF_BOUNDS`, `parseClampedCompactInt`, `sanitizeCompactFont`, `sanitizeCompactDesign` 신설 및 슬라이더 `Number.isFinite` 가드로 비정상 값 저장 차단.
    - `useDesktopTimerState.ts`: 대기(`!isTimerRunning && !justStopped`) 상태에서 시간 입력 또는 타이머 모드 변경 시 `remainingSeconds`·`totalSeconds` 즉시 동기화(정지 스냅샷 보존).
    - `server.ts`: `CUSTOM_PORT` 환경 변수 정수 범위(`1..65535`) 검증 추가.
    - `scripts/sync_version.py`: `cpp/include/pc_v3/self_updater.hpp`, `cpp/src/self_updater.cpp`, `build.bat`, `build_cpp.bat`, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `.github/workflows/release.yml`까지 단일 버전 원천(`v3.0.1`) 자동 동기화 편입 (`TS-34` 검증).
- **번들 최적화 (`vite.config.ts`, `App.tsx`, `DesktopNetworkSchedulerWindow.tsx`)**: `vendor-react`/`vendor-charts`/`vendor-motion` 청크 분리 및 주요 탭·모달 `React.lazy` 적용으로 메인 번들을 `~1.28MB`에서 `~647KB`로 감축.
- **단위·통합·C++20 검증**: `npm test` **92/92** 통과(`tests/unit.test.ts` `TS-01`~`TS-34` **74/74**, `tests/scriptGenerators.test.ts` `SG-01`~`SG-11` **11/11**, `tests/backupHelpers.test.ts` `BK-01`~`BK-07` **7/7**), `TS-08` Express REST API 통합 테스트 **5/5** 통과, C++20 `-Wall -Wextra -Werror` 스위트 **10/10** 전 항목 통과.

---

## [v3.0.0] - 2026-12-16 (Commercial Release · C++20 Win32 + WebView2 전면 전환 · v3.0 암호화 프로토콜 · 시스템 트레이 & VC 런타임 독립형 정적 링크)

### 🔧 0-3. 미적용·미연결 기능 전수 복구 (Native 12종 DLL 전량 연동 · 유휴 잠금 · 스마트 절전 · 데스크톱 UI 패리티) (2026-12-16)
- **`NativeHardwareSuite` 12대 순수 창작 DLL 전량 로드 및 하드웨어 제어 브리지 완비 (`win32_webview2_host.hpp`, `win32_webview2_host.cpp`)**:
  - 기존 4종(`PowerCoreNative`, `FirewallNative`, `SysPowerHook`, `PowerExecNative`)만 로드되던 `NativeHardwareSuite::loadAvailableDlls()`를 `DiskFlushNative`, `LowLevelInputIdleNative`, `DisplayDdcNative`, `AudioDimmerNative`, `NetBeaconEngine`, `ScheduleCrypto`, `CommanderTcpDispatcherNative`, `CommanderPingScannerNative` 포함 **12대 전체 DLL** 멱등 로드·해제로 확장.
  - 전원 종료/재시작/절전/최대 절전/로그아웃 직전 `preShutdownSync()` (`DiskFlushNative.dll` `NativePreShutdownSync`)를 호출하여 NTFS 볼륨 및 레지스트리 하이브를 동기화하고, 종료·절전 진입 전 `AudioDimmerNative.dll` `NativeFadeMasterVolume(0.0f, 250)`으로 오디오 팝 노이즈 방지.
  - WebView2 JSON-RPC에 `get_system_idle_ms` (`LowLevelInputIdleNative.dll`), `set_display_brightness` (`DisplayDdcNative.dll`), `set_system_mute` (`AudioDimmerNative.dll`) 핸들러 신설 및 `cpp_v3_test` `testTrayStateAndHostControls` 검증 보강.
- **원격 명령 이벤트 푸시 & 백그라운드 유휴 잠금/스마트 절전/데스크톱 모달 패리티 복구 (`power_controller_main.cpp`, `DesktopAppView.tsx`, `App.tsx`)**:
  - 클라이언트 에이전트 원격 명령 수신 시 `remote_command` WebView 이벤트를 발행하고, UI에서 `remote_command`·`rule_triggered` 이벤트를 수신해 즉시 로그·토스트·알람 사운드를 재생하도록 복구.
  - 트레이 최소화·타 앱 작업 중에도 정확한 유휴 감지가 동작하도록 네이티브 모드 `idleLockEnabled`를 `get_system_idle_ms` Win32 유휴 시간 폴링과 연결.
  - 데스크톱 뷰 스마트 절전(`<20%` 배터리) 실구동(상단 `ECO` 배지·화면 디밍·`set_display_brightness` 백라이트 절감·전환 로그), `OS 음소거` 버튼, `PowerNetworkScheduler` 상단 명시적 `설정(Settings)` 버튼, 데스크톱 모드 `StartupTodayTasksModal`·저배터리(`<=15%`) 지속 경고 토스트 연동 복구.

### 🛡️ 0-2. 12차 전수 자아성찰(Deep Audit) · 동시 큐 플러시 · 다중 어댑터 재할당 · 패키징/문서 정합화 (2026-12-16)
- **다중 어댑터 UDP `9985` 버퍼 재할당 & 동시 큐 플러시 경합 해소 (`net_v3_transport.cpp`, `network_scheduler_main.cpp`)**:
  - `NetV3Transport::isLocalTargetMatch()`에 `GetAdaptersAddresses` `ERROR_BUFFER_OVERFLOW` 재시도를 추가하여 가상 네트워크 어댑터 다수 PC에서도 실 LAN UDP `9985` 수신 정합성 확보.
  - `flushPendingQueueForHost()`를 전역 드롭 플래그(`flush_busy`)에서 `std::mutex flush_mtx` 직렬화 및 종료 시 상태 복원 방식으로 전환해 동시 접속 PC의 대기 명령 누락 방지.
- **시작 트레이 레지스트리 동기화 · DLL 임시 산출물 격리 & 문서 경로 통일 (`power_controller_main.cpp`, `network_scheduler_main.cpp`, `scripts/build_packages.py`, `docs/*`)**:
  - `save_agent_prefs`에서 `boot_to_tray` 변경 시 기존 Windows `Run` 레지스트리 `--tray` 인자를 즉시 재동기화하고, MSVC 12종 DLL 빌드 중간 파일(`/Fo:`, `/IMPLIB:`)을 임시 폴더에 격리·정리 및 `vswhere` `vcvars64.bat` 폴백 추가.
  - 전체 기술 문서 내 동일 PC 공유 경로를 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat`로 일괄 통일.

### 🛡️ 0-1. 11차 전수 자아성찰(Deep Audit) · 트레이 확인창/OS 로케일·POSIX 경로 격리 & SSOT 정합화 (2026-12-13)
- **Win32 트레이 숨김 상태 즉시 종료/재시작 확인창 최상위 포커스 & 창 클래스 역할 분리 (`cpp/src/win32_webview2_host.cpp`)**:
  - 메인 창이 트레이로 숨겨진(`SW_HIDE`, `IsWindowVisible(hwnd) == FALSE`) 상태에서 트레이 우클릭 메뉴 `[즉시 PC 종료]` / `[즉시 PC 재시작]`을 선택할 때 확인 `MessageBoxW`가 숨겨진 창 뒤에 묻히지 않도록 소유자(`nullptr`)와 `MB_SETFOREGROUND | MB_TOPMOST` 플래그를 동적 분기 적용.
  - `runDesktopAppLoop()` 윈도우 클래스명(`lpszClassName`)을 `PowerControllerV3HybridWnd` / `PowerNetworkSchedulerV3HybridWnd`로 역할 분리.
- **트레이 풍선 알림 OS UI 언어 자동 감지 (`cpp/apps/power_controller_main.cpp`)**:
  - `lang_pref`가 미설정(`""` 자동)일 때 한국어 하드코딩 대신 `resolveTrayKoreanLang()`으로 Windows UI 언어(`GetUserDefaultUILanguage()`)를 자동 판별하여 빠른 예약·타이머 취소 풍선 알림을 일관되게 표시.
- **POSIX 데이터 격리 & 테스트/버전 동기화/저장소 위생 보강 (`win32_webview2_host.cpp`, `cpp_v3_test.cpp`, `push_to_github.ps1`, `sync_version.py`, `.gitignore`)**:
  - `writableDataPath()`의 비-Windows 분기가 작업 디렉터리 대신 `$POWERCONTROLLER_SUITE_DATA_DIR` / `$HOME/.local/share` / 임시 폴더를 사용하도록 격리하고, `cpp_v3_test.cpp` 내 테스트 `.lic` 파일을 임시 디렉터리 생성·자동 삭제하도록 교정해 루트 잔여 `.lic` 생성 차단.
  - `push_to_github.ps1` 폴백 버전을 `3.0.0`으로 교정 및 `scripts/sync_version.py` 자동 동기화 대상에 편입하고, `.gitignore`에 `.data/`, `build_cpp/`, `*.lic` 추가.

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
  - `PowerController.exe` (`cpp/apps/power_controller_main.cpp`) 및 `PowerNetworkScheduler.exe` (`cpp/apps/network_scheduler_main.cpp`) 모두 Python/Tkinter 의존성 없는 **네이티브 C++20 + Win32 + Microsoft Edge WebView2 하이브리드 아키텍처**로 재구축.
  - 기존 12종 순수 창작 C/C++ DLL(`PowerCoreNative.dll`, `FirewallNative.dll`, `SysPowerHook.dll`, `PowerExecNative.dll` 등) 동적 로드(`NativeHardwareSuite`) 및 Win32 네이티브 시스템 트레이·**30초 자동 닫힘 규칙 알림 모달(`showRuleNotificationModal30s`)** 탑재.
  - CMake 기반 Windows x64 빌드 파이프라인 (`cpp/CMakeLists.txt`, `build_cpp.bat`) 및 C++20 단위/루프백 소켓 검증 스위트 (`cpp/tests/cpp_v3_test.cpp`) 구축.

### 🔑 2. 상용 HWID 바인딩 라이선스 인증 및 대수(Seat Quota) 제한 엔진 (`LicenseEngine`)
- **Tier 체계 및 좌석 수 제한**:
  - **TRIAL**: 최대 **5대** PC 제어 제한 (평가판)
  - **PRO**: 최대 **50대** PC 제어 허용 (표준 컴퓨터실/기업용)
  - **ENTERPRISE**: **무제한** PC 제어 허용 (`PERPETUAL` / 커스텀 만료)
- **오프라인 암호화 서명 키 (`PCR3-...`)**: 장치 하드웨어 지문(`PC30-XXXX-XXXX-XXXX`, Windows `MachineGuid` + 볼륨 시리얼 + 물리 MAC SHA-256) 바인딩 및 HMAC-SHA256 24자리 서명 검증으로 키 위조·무단 복제 방지.
- **프론트엔드·백엔드 동시 쿼터 차단**: `LabNetworkFleetPanel` 병렬 제어 및 순차 WOL 실행 시 허용 대수 초과 시 즉시 차단하고 상용 라이선스 센터(`CommercialLicenseModal`)로 안내.

### 🔐 3. Commercial v3.0 암호화 통신 규약 & 엄격 리플레이 방어 (`proto_ver: "3.0"`)
- **레거시 v2.9.x 비호환 및 강제 업그레이드**: `proto_ver == "3.0"` 이외의 모든 레거시 평문/구버전 패킷 즉시 거부 (`UnsupportedProtocolVersion`).
- **필수 HMAC-SHA256 & 인증 암호화 (`CryptoV3`)**: `[16B Random Salt][32B HMAC-SHA256 Tag][Keystream Ciphertext]` 봉투 직렬화 및 알파벳 정렬 Canonical JSON HMAC 서명 상수시간(`constantTimeEquals`) 검증.
- **Anti-Replay 이중 방어 (`ReplayGuard`)**: UTC `±60s` 타임스탬프 허용 윈도우 + `120s` TTL / `8192`-슬롯 `msg_id` 논스 캐시로 재전송·캡처 패킷 리플레이 공격 100% 차단.

### 🛠️ 4. C++20 Commercial v3.0.0 전수 자아성찰(Deep Audit) 3차 결함 수정 및 CI/WebView2 안정화
- **WebView2 `Program Files` UAC `E_ACCESSDENIED` 해결 (`Win32WebView2Host`)**: `writableDataPath()` 도입으로 `WebView2Cache`, `.lic`, `power_scheduler_rules.json`, `fleet_roster_v3.json`을 `%LOCALAPPDATA%\PowerController\`로 격리 저장(실행 폴더 내 `portable.flag` 존재 시 포터블 모드 지원), `CreateCoreWebView2EnvironmentWithOptions` `userDataFolder` 명시 전달 및 비동기 COM 생성 중 창 파괴 가드(`window_destroyed`)·`put_IsVisible(TRUE)`·WebView2 런타임 미설치 폴백 창(`WM_WEBVIEW2_FALLBACK`) 적용.
- **시작 프로그램 실행 시 CWD 독립 경로 해석**: `executableDirectory()` 기반 DLL(`NativeHardwareSuite`) 및 UI(`dist/index.html`) 탐색으로 작업 디렉터리 변경 환경에서도 리소스 누락 방지.
- **실LAN UDP 9985 우회 수신·WOL·소켓·파서 하드닝 (`NetV3Transport`, `CryptoV3`, `LicenseEngine`)**: `local_bind_ip_` 기본값을 `"auto"`로 전환하고 `GetAdaptersAddresses` / `getifaddrs` 기반 실제 NIC IPv4 매칭(`isLocalTargetMatch`) 적용, `sendWolMagicPacket` `inet_pton` 반환값 엄격 검증, Windows `closeSocket` `shutdown(SD_BOTH)` 추가, `jsonExtractBool` 토큰 경계(`true_foo` 오인 방지) 및 `validateLicenseKey` 좌석 문자열 숫자 전용 검증 보완.
- **UI ↔ C++ 런타임 양방향 RPC 완성 & CI/버전 동기화 일원화**: `App.tsx`의 `reset_to_trial` / `simulate_replay_test` WebView2 RPC 연동 완성, GitHub Actions(`release.yml`)에 `Microsoft.Web.WebView2` NuGet SDK 자동 프로비저닝 추가 및 `sync_version.py` / `clean_github_release_assets.py` / `version_*.txt` SSOT `v3.0.0` 일괄 동기화.
- **설치 직후 실행 오류(`CreateProcess 실패; 코드 2`) & MSVC/한글 경로/패키징 검증 전면 보강**: `cpp/CMakeLists.txt` 및 Windows C++ 소스 전반에 `NOMINMAX`·`WIN32_LEAN_AND_MEAN` 적용(`std::max`/`std::min` MSVC 충돌 해소) 및 한글 Windows 경로 UTF-8/Wide(`fsPathFromUtf8`) 전환, `vite.config.ts` 상대 경로 `base: './'` 설정으로 WebView2 `file://` 자산 로딩 보장, `PowerController.iss` 핵심 바이너리 `skipifsourcedoesntexist` 제거 및 `scripts/build_packages.py`·`release.yml` 컴파일/산출물 무결성 필수 검증 게이트 적용.
- **사용자 확인 후 셀프 업데이트 파이프라인(`SelfUpdater`) 지원**: WinHTTP 기반 GitHub Releases API 자동 조회(`check_for_updates`), 공식 GitHub HTTPS 도메인 화이트리스트·파일명 새니타이징·PE(`MZ`)/SHA-256 검증, WebView2 2단계 확인 모달 및 Win32 폴백 대화상자를 통한 명시적 사용자 동의(`user_confirmed`) 게이트, UAC-안전 `%LOCALAPPDATA%\<AppName>\updates\` 다운로드 후 `ShellExecuteExW` 인스톨러 위임 및 `/SILENT /relaunch=1` 업데이트 완료 후 자동 재시작 구현.
- **메인앱 · 네트워크 관리용앱 2종 완전 분리 빌드 & 전용 UI 직결 진입**:
  - **독립 설치 마법사 2종**: `PowerController_Setup_v3.0.0.exe`(`%ProgramFiles%\PowerController`, `%LOCALAPPDATA%\PowerController`, 가상 호스트 `powercontroller.local`) 및 `PowerNetworkScheduler_Setup_v3.0.0.exe`(`%ProgramFiles%\PowerNetworkScheduler`, `%LOCALAPPDATA%\PowerNetworkScheduler`, 가상 호스트 `powernetworkscheduler.local`, 개별 `AppId`·방화벽 규칙).
  - **역할별 전용 UI & 독립 셀프 업데이트**: `PowerNetworkScheduler.exe` 실행 시 시뮬레이터 전환 바 없이 **50대 네트워크 통합 관제 타워**로 직결 진입하며, GitHub 릴리스 조회/설치 시 각 앱의 `*_Setup_*.exe` 에셋만 엄격 필터링·검증·재시작(`PowerController.iss`, `PowerNetworkScheduler.iss`, `scripts/build_packages.py`, `clean_github_release_assets.py`, `release.yml`).

### 🔒 5. 4차 전수 자아성찰(Deep Audit) · UX 분리 개편 · 보안 하드닝 & SSOT 문서 현행화 (2026-12-07)
- **일반 사용자용 `PowerController` vs 관리자용 `PowerNetworkScheduler` UI/UX 전면 정돈**:
  - `PowerController` 초기 실행 크기를 **`860×630`**, 기본 시작 테마를 **베이지(`beige`)**로 통일하고 네트워크·관리자·라이선스 관련 UI와 이모지·장식 배지를 제거해 4탭(`간편 제어`, `반복 스케줄`, `동작 기록`, `환경 설정`) 표준 유틸리티 창으로 정돈.
  - `PowerNetworkScheduler`는 좌측 50대 좌석맵/목록 + 우측 고정 제어 패널 2단 분할 레이아웃으로 재구성하고, 가짜 지연시간(`latencyMs`)·모의 폴링 응답을 제거하여 C++20 / Express 실제 호스트/LAN 통신만 반영하도록 개선.
  - 헤더 로고(`PowerController.png`) 깨짐 현상을 `naturalWidth === 0` 인라인 SVG 폴백, `public/` 자산 정규화, `scripts/build_packages.py`의 양측 앱 `dist/` 번들 자동 스테이징으로 영구 해소.
- **시크릿 관리 · 라이선스 경계 · SSRF · WebView RPC 보안 하드닝**:
  - 모든 하드코딩 공용 시크릿/마스터 키 기본값을 제거하고 `POWERCONTROLLER_SITE_SECRET` 미지정 시 OS CSPRNG(`BCryptGenRandom` / `node:crypto` / `secrets`)로 32바이트 시크릿을 생성해 영구 저장(`site_secret.dat`, `.data/fleet_security_v3.json`).
  - 상용 `PCR3` 라이선스 서명 키/검증 로직을 브라우저 번들(`src/utils/licenseV3.ts`, `CommercialLicenseModal.tsx`)에서 분리하여 C++20 `LicenseEngine` RPC 또는 Express 서버(`POST /api/license/verify`, `POST /api/license/demo-key`)에서만 처리.
  - `server.ts`(`/api/fleet/poll`, `/api/fleet/dispatch`) 및 C++20 `NetV3Transport`에 LAN 전용 IPv4 SSRF 가드(`isAllowedLanIpv4`: RFC-1918 사설망·루프백만 허용, `169.254.x.x` 메타데이터/공인 IP 차단) 적용.
  - WebView2 RPC에서 호스트 시크릿 무단 덮어쓰기 파라미터를 차단하고 Win32 폴백 UI 출력에 `htmlEscapeText()` 적용, `vite@^6.4.6`·`express@^4.22.3`·`@tailwindcss/vite@^4.3.5` 보안 패치 업그레이드 및 전체 공식 채널(`AhBiYout` · `(주)청운정보시스템`)·SSOT `v3.0.0` 문서 일괄 갱신.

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
- **MSVC Release(`-DNDEBUG`) `cpp_v3_test.exe` `__fastfail(0xC0000409)` 크래시 수정 (`cpp_v3_test.cpp`)**: `<cassert>` `assert(...)`가 Release 빌드에서 컴파일 타임 소거되며 부수효과 호출까지 건너뛰던 결함을 `PC_REQUIRE(cond)` 상시 검증 매크로로 교체하고 취소 회귀 테스트(`executePowerAction("cancel")`) 추가.
- **소켓·워커 스레드 수명 & 이중 닫힘 방지 (`net_v3_transport.hpp/.cpp`)**: `WorkerGuard`로 `stopAll()` 시 분리 워커 스레드 종료를 대기하고, 리스너 소켓 핸들 값 캡처 및 `send_mutex` 하 `sock` 단일 정리로 소켓 이중 닫힘 및 해제 후 접근 경쟁 차단.
- **HWID MAC 열거 버퍼 재할당 & 전원 취소·DHCP 세션 정합 (`license_engine.cpp`, `win32_webview2_host.cpp`, `power_controller_main.cpp`, `network_scheduler_main.cpp`, `server.ts`)**: `GetAdaptersAddresses` `ERROR_BUFFER_OVERFLOW` 재할당 처리, `NativeHardwareSuite::executePowerAction("cancel")` 및 에이전트 `action="cancel"` 실작동 연결, `rules_list` 및 세션 종료 시 HWID 기반 호스트 매칭·마이그레이션 보강.
- **스크립트·UI·인스톨러·방화벽·SSOT 보완 (`scriptGenerators.ts`, `FavoritesManager.tsx`, `PowerNetworkScheduler.iss`, `native_bridge.py`, `sync_version.py`, `release.yml`)**: Python 생성 스크립트 f-string 오작동 수정, 즐겨찾기 시/분/초 입력 클램핑, `PowerNetworkScheduler.iss` 내장 스크립트 및 `native_bridge.py` `TCP 9989/9990` 규칙·`v3.0.0` SSOT 동기화 완결.

---

## [v2.9.2] - 2026-10-17 (개별 디바이스 제어판, 자동 언어 감지, 4대 테마 고대비 및 전수 감사 픽스)

### 🖥️ 1. 50대 컴퓨터실 통합 원격 제어 타워 (`PowerNetworkScheduler`) & 개별 디바이스 제어판 (`DeviceController`)
- **50대 컴퓨터실 병렬 관제 엔진 & 재시도(`ThreadPoolExecutor` / Bounded Worker)**: `network_scheduler.py`에 최대 24스레드 병렬 TCP/UDP 배치 디스패처, 실시간 진행률 바(`Done / Total · OK · Fail`), 및 실패 PC 원클릭 재시도(`Retry Failed`) 탑재.
- **좌석 배치 그리드 뷰(`5/8/10`열) ↔ 정렬 가능한 상세 목록 뷰**: 웹 대시보드(`Lab Fleet 50` 탭), 데스크톱 네이티브 뷰(`PowerNetworkScheduler.exe`), 독립형 Python 앱 모두에서 단일 로스터 상태 기반 2종 뷰 즉시 전환 및 그룹·상태·키워드 필터 제공.
- **IP 대역 스캐너 · RFC-4180 CSV 좌석 일괄 등록 · 교시별 프로필 & 순차 WOL**: `start_ip–end_ip` IPv4 범위 자동 좌석 배정, `seat_no,ip,mac,hostname,group,row,col,memo` CSV 가져오기/내보내기, 일과·교시별 다중 규칙 번들 일괄 배포, 스위치 과부하 방지 `100ms~1000ms` 순차 WOL 기상 및 15초 실시간 생존·타이머 폴링 지원.
- **독립형 전송기 OS 언어 자동 감지(KO/EN) & 프리-버그 전수 수정**: Windows/Linux OS 로케일 자동 감지 + 상단 `KO | EN | Auto` 실시간 전환 및 `network_pc_groups.json` 저장, 기존 5건의 잠재 결함 수정 및 `main.py` 원격 즉시 제어(`sleep`/`screenoff`/`lock`/`alarm`) + 실시간 타이머 폴링 응답 확장.
- **개별 PC 즉시 원격 제어 패널**: 웹 사이드바/뷰 및 데스크톱 네이티브 뷰(`DeviceController.exe`)에서 등록된 50대 PC별로 **종료(Shutdown), 재시작(Restart), 절전(Sleep), 화면끔(Screen Off), 비상 알람(Alarm)**을 개별 또는 다중 선택하여 즉시 송출.

### 🌐 2. 브라우저/OS 기본 언어 자동 감지 & 동적 다국어 스크립트 생성
- **자동 감지 및 수동 토글 공존 (`src/utils/i18n.ts`)**: 최초 방문 시 `navigator.language` 기반 한국어/영어(`KO`/`EN`) 자동 감지(`auto`), 수동 전환(`manual`) 및 `Auto Reset` 복원 기능 지원.
- **UI & 생성 스크립트 전 영역 실시간 다국어 연동**: 웹 대시보드, 데스크톱 네이티브 뷰뿐만 아니라 `scriptGenerators.ts`에서 생성되는 **Python 제어기 및 Inno Setup 스크립트의 주석과 UI 레이블까지 동적 다국어 갱신**.

### 🎨 3. 4대 테마(다크, 그레이, 화이트, 베이지) 완벽 연동 및 컴팩트 위젯 고대비 개편
- **전체 컴포넌트 테마 동기화**: `DesktopAppView`, `CompactWidget`, `AdvancedScheduler`, `CommandCopier`, `FavoritesManager`, `StartupTodayTasksModal`, `SmartAdvisorModal` 전반에 화이트(`white`) 및 베이지(`beige`) 테마 정밀 매핑.
- **고대비 시인성 극대화**: 밝은 테마 환경에서 하드코딩된 어두운 카드/텍스트(`bg-[#18181b]`, `text-slate-200` 등)가 묻히거나 반전되는 문제를 전면 교정하고 고대비 텍스트 컬러(`text-[#0f172a]`, `text-[#2c2217]`) 및 패널/입력창 토큰 적용.
- **`CompactWidget` 슬림 바(`minimal_bar`) 설정 드로어 복구**: 슬림 바 위젯에서도 설정 버튼 클릭 시 플로팅 설정 드로어가 정상 렌더링되도록 수정하고 `App.tsx`의 위젯 디자인 식별자(`cyber_hud`, `minimal_bar`, `retro_led`, `clean_card`) 및 레거시 마이그레이션 일원화.

### 🐛 4. 전 영역 자아성찰(Deep Audit) 1·2차 버그 수정 및 안정화
- **타이머 카운트다운·스레드 안전성·리소스 누수 교정**: `App.tsx`와 `DesktopAppView.tsx`의 카운트다운 완료·경고음 호출 분리, `App.tsx` `navigator.getBattery()` `levelchange`/`chargingchange` 리스너 참조 동일성 보장으로 해제 누수 제거, `network_scheduler.py` 백그라운드 스레드(`_execute_parallel_batch`, `_scan_ip_list`, `_poll_all_known_silent`) 공유 딕셔너리 갱신의 Tkinter `root.after(0, ...)` 메인 스레드 마샬링 및 0초 도달 시 `timer_running=False` 전환, `LabNetworkFleetPanel.tsx` RFC-4180 CSV 파서/IPv4 검증 및 오프라인 대상 우선 WOL 정렬 적용.
- **iFrame 안전 UX & UI 다듬기**: 웹 뷰의 네이티브 `confirm()` 호출 제거 및 인앱 토스트 교체, `FavoritesManager` 6모드 그리드 2행 고아 버튼 정렬(`grid-cols-3 sm:grid-cols-6`), `BatteryHistoryChart` 및 `StartupTodayTasksModal` 누락 다국어 문구 현지화.
- **버전 동기화(`sync_version.py`) 및 빌드·릴리즈 스크립트 SSOT 일원화**: `main.py`의 `GITHUB_REPO_OWNER`를 `AhBiYout-all`로 수정, `scripts/build_packages.py` 및 `scripts/clean_github_release_assets.py`가 실행 작업 디렉터리에 관계없이 `ROOT_DIR/package.json`을 읽도록 수정(미존재 `apply_shared_schedules.py` 참조 제거), `build.bat`이 `package.json` SSOT를 최우선 참조하도록 개선.

### 📦 5. Inno Setup 6 표준 설치 흐름 · 프로그램 추가/제거 정식 등록 · 방화벽 무음 등록
- **표준 설치 진행 순서 구현 (`PowerController.iss` & `scriptGenerators.ts`)**: `기존 실행 중인 앱 강제 종료` → `기존 설치 감지 시 삭제(클린 설치)/덮어쓰기 질의` → `라이선스 선언(KO/EN)` → `설치(Unpacked Multi-File)` → `완료 화면(wpFinished) 바탕화면 바로가기 체크` → `앱 바로 실행` 순서로 정밀 구성.
- **Windows 프로그램 추가/제거 정식 등록 & 레거시 키 정리**: `Uninstallable=yes`, `CreateUninstallRegKey=yes`, `UninstallDisplayName`, `UninstallDisplayIcon`, `UninstallFilesDir` 명시 및 레거시 Python 설치 키 중복 정리.
- **Windows Defender Firewall 사전 무음 등록**: 메인(`PowerController.exe`), 커맨더(`PowerNetworkScheduler.exe`), 전용 포트(TCP 9988, UDP 9985, UDP 9986) 및 버전 표기 명칭(`PowerController v2.9.2`) 동시 등록 및 제거 시 자동 정리.

### ⚙️ 6. 12대 순수 창작 네이티브 DLL 고도화 · 전수 감사 패치 · `PowerExecNative.dll` 신설
- **신규 12번째 순수 창작 DLL `PowerExecNative.dll` (`native/power_exec_native.c`)**: `SE_SHUTDOWN_NAME` 프로세스 토큰 특권 획득 후 `InitiateSystemShutdownExW` / `ExitWindowsEx` 및 정식 C ABI `SetSuspendState`(기존 `rundll32` 스택 ABI 결함 해소)를 직접 호출하여 서브프로세스 없이 종료·재시작·절전(S3)·최대 절전(S4)·로그아웃 실행 및 `DiskFlushNative` 캐시 플러시 연계.
- **기존 11대 DLL 1·2차 전수 감사 및 결함 수정**:
  - `AudioDimmerNative.dll` & `FirewallNative.dll`: **손상된 Windows SDK COM GUID (`CLSID_MMDeviceEnumerator`, `IID_INetFwPolicy2`, `CLSID_NetFwRule`, `IID_INetFwRule`) 공식 값 정밀 복원**, `DllMain` 전역 COM 제거 및 per-call RAII(`ScopedComInit`/`ScopedAudioCom`) 전환, Audio QPC 단일 엔드포인트 페이드 최적화.
  - `ScheduleCrypto.dll`: Base64 디코드 테이블 256원소 전체 초기화, 비최종 4문자 블록 내 `'='` 포함 등 잘못된 Base64 패딩 엄격 거부, OS CSPRNG(`RtlGenRandom`) 솔트 적용, `constant_time_compare` HMAC 검증.
  - `CommanderTcpDispatcherNative.dll` & `CommanderPingScannerNative.dll`: 비동기 `FIONBIO` + `select()` 타임아웃으로 스택 UAF 크래시 원천 제거, `NativeSendRuleCommandWithAck` 신설, 스레드 안전 `WSAStartup`, `NativeSendWakeOnLanEx` 및 32스레드 C 풀 `NativeBatchScanLanTargets` 병렬 스캐너 신설.
  - `PowerCoreNative.c`, `SysPowerHook.c`, `NetBeaconEngine.c`, `DisplayDdcNative.dll`, `LowLevelInputIdleNative.dll`, `DiskFlushNative.dll`: `PowerCoreNative` `DLL_PROCESS_DETACH` `lpvReserved == NULL` 가드로 프로세스 종료 데드락 방지, `SysPowerHook` 타임아웃/초기화 실패 시 워커 스레드 핸들 누수 및 `g_WorkerThreadId` 정리, `inet_pton` 전환, `SendMessageTimeoutW` 데드락 방지, 동적 프로세스 트리 확장·사이클 가드, VESA min/max 정규화 및 `NativeGetHardwareBrightness` 구현, 32비트 롤오버 오차 제거.
- **통합 빌드 및 브리지 일원화**: `native_bridge.py`(`encrypt_schedule_payload` 내 섀도우 `import os` 제거, `set_hardware_brightness` 및 Core Audio·Idle 래퍼 완비), `main.py`, `network_scheduler.py`, `schedule_share_builder.py`(무음 프로세스 종료 연계), `installer.py`, `build.bat`, `PowerController.iss`, `scripts/build_packages.py`, `scriptGenerators.ts`에 12대 DLL 컴파일·번들·호출 파이프라인 완비 및 `docs/pure_custom_dll_architecture.md` · `docs/dll_specification.md` 상세 기술 등록.

### 🔗 7. 메인 컨트롤러 · 네트워크 스케줄러 · 디바이스컨트롤 3자 연결성 전수 점검 및 수정
- **소켓·UDP 바이패스·C++ TCP ACK 경로 통합 수정**:
  - `main.py`: `_net_state_lock` 락 기반 스레드 안전 원격 상태 캐싱(`receiver_enabled`, `auth_token`) 및 `on_token_change` 자동 영구 저장, `log_event()`/`messagebox`/Tk 위젯 갱신 `root.after(0, ...)` 마샬링, `handle_network_client()` 루프 분할 수신(최대 64KB), UDP 9985 `target_ip` 호스트 필터링·에코, `immediate_power` `logout` 분기 및 안전한 원격 종료(`_safe_exit_after_remote_power`), `query_status`/`client_sync_poll` 내 `timer_paused`/`receiver_enabled` 필드 추가, **원격 규칙 수신 알림창(`show_network_rule_notification_modal`) 30초 카운트다운 자동 닫힘 및 비차단 교체 전환**.
  - `native/commander_tcp_dispatcher.cpp`: `NativeSendRuleCommandWithAck` 다중 세그먼트 `recv()` 루프 보완으로 대용량 JSON ACK 절단 방지.
  - `network_scheduler.py`: `_handle_incoming_beacon`의 `PENDING_RESPONSES` `target_ip` 엄격 매칭으로 50대 병렬 응답 교차 혼선 제거, `target_ip`·HMAC-SHA256 `signature` 사전 봉인, 중복 브로드캐스트 송신 제거, `timer_paused` 텔레메트리 추적 및 `on_context_menu_power` 메인 스레드 마샬링 적용.
- **프론트엔드 3중 제어 허브 상태 통합 (`App.tsx`, `DesktopAppView.tsx`, `LabNetworkFleetPanel.tsx`, `types.ts`)**:
  - 웹(`Lab Fleet 50`) · 데스크톱(`PowerNetworkScheduler.exe`) · 개별 제어판(`DeviceController.exe`) 간 50대 로스터(`labDevices`), 선택 IP, 실시간 콘솔 로그, 좌석 `#01`(호스트 PC) 타이머 상태(`timerPaused` 포함) 단일 상태 동기화.
  - `HostControlBridge` 연동 및 양방향 보안 토큰/TCP 9988 수신 허용 잠금(`hostAuthToken`, `schedulerAuthToken`, `masterRecoveryKey`) 제어 바인딩(비제어 `defaultValue` 제거), `DeviceController.exe` 오프라인 PC 오판 방지·WOL 기상·로그아웃·검색/상태 필터·원클릭 창 전환 추가.

---

## [v2.9.1] - 2026-10-09 (GitHub 릴리스 자동화, 실시간 자동 업데이트 및 크로스 플랫폼 패키징)

### 🚀 1. GitHub Releases 기반 실시간 자동 업데이트 시스템 구축
- **실시간 버전 비교 & 자동 알림 팝업**:
  - `https://api.github.com/repos/AhBiYout-all/PowerController/releases/latest` API 실시간 통신 연동.
  - 새 버전 감지 시 상단 그래디언트 배너 및 인터랙티브 업데이트 안내 팝업창(`UpdateModal`) 자동 실행.
  - 팝업창 구성: Windows 공식 설치 프로그램 다운로드 버튼, 깃허브 저장소 및 릴리스 경로, 현재 버전(`v2.9.1`) vs 최신 릴리스 버전 비교 카드, 상세 패치 노트, 제작자(`AhBiYout`) 및 공식 채널(구글 블로그, 소속사) 카드.

### 🌐 2. 제작자 및 공식 채널 표준화
- **개발자명**: `AhBiYout`
- **GitHub 공식 계정**: `AhBiYout-all` (`https://github.com/AhBiYout-all`)
- **기본 저장소**: `https://github.com/AhBiYout-all/PowerController`
- **공식 구글 블로그**: `https://ahbiyoutvibe.blogspot.com/`
- **소속사**: `https://www.cisnet.co.kr`

### 🔒 3. 개인정보 및 보안 보호 (PII Shield)
- 깃허브 업로드 시 개인 이메일 및 개인 식별 정보(PII) 절대 노출 금지.
- Git Commit Author를 `AhBiYout-all <AhBiYout-all@users.noreply.github.com>`으로 규격화.
- `.gitignore` 하드닝: 임시 파일, 개인 환경설정 파일, 포터블 바이너리, 로그, 비밀 키 누출 차단.

### ⚙️ 4. GitHub Actions CI/CD 워크플로 공식 규격 준수 (Node.js 22 LTS / 24 전환)
- **Node.js 20 EOL 대응**: GitHub Actions 러너에서 Node.js 20 사용이 공식 중단(Deprecated)됨에 따라 최신 **Node.js 22 LTS** 환경으로 완전 전환.
- **Windows 공식 인스톨러 자동 빌드**:
  - Inno Setup 6 기반 폴더 풀림(Unpacked Multi-File) 공식 인스톨러 (`PowerController_Setup_v2.9.1.exe`) 자동 컴파일 및 릴리스 배포.
- **릴리스 자산 정제 정책**: 릴리스 자산(Release Assets)에는 오직 순수 **공식 인스톨러 파일만 첨부**하고, 불필요한 zip/포터블/개발문서 파일은 자동 제외.

### 💿 5. Inno Setup 설치 마법사 엔지니어링 표준화
- **폴더 풀림(Unpacked Multi-File) 개별 파일 설치**:
  - 압축 단일 파일이 아닌 시스템 친화적인 개별 파일 설치 구조 구현.
  - 불필요한 개발용 문서 및 포터블 파일 배포 제외.
- **기존 앱 감지 및 삭제/덮어쓰기 질의**:
  - 기존 설치본 발견 시 사용자에게 클린 설치(완전 삭제 후 설치) 또는 덮어쓰기(업그레이드) 선택 다이얼로그 표시.
- **무인 설치(Silent Install) 완벽 지원**:
  - `/SILENT`, `/VERYSILENT`, `/NORESTART`, `/SUPPRESSMSGBOXES` 스위치 지원.
  - 사내 원격 배포 시 백그라운드 무인 설치 완료.
- **Windows Defender 방화벽 무음 사전 등록**:
  - 기본 이름(`PowerController (Inbound/Outbound)`) 및 버전 명기 이름(`PowerController v2.9.1 (Inbound/Outbound)`) 동시 등록.
  - 커맨더 앱(`PowerNetworkScheduler`) 및 전용 통신 포트(TCP 9988, UDP 9985, UDP 9986) 등록.
  - 프로그램 삭제 시 방화벽 규칙 자동 소거.

---

## [v2.9.0] - 2026-10-06 (C/C++ 네이티브 엔지니어링 및 효과음 엔진)
- 7대 Pixabay 프리미엄 사운드 테마(`classic`, `marimba`, `crystal`, `scifi`, `westminster`, `urgent`, `bubble`)
- 상황별 사운드 믹서 및 데스크톱 전용 사운드 스튜디오
- 헤더 Mute All (즉시 0% 음소거 / 원복) 토글
