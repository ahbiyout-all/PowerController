# PowerController v3.4.0 Multi-Language Architecture Consolidation Guide

본 문서는 저장소의 다중 언어(TypeScript / Python / C++20 / C / Inno Setup / Batch) 구조를 단순화하고 단일 소스(SSOT)로 유지하기 위해 적용된 정리 내역과 레거시 파일의 유지 정책을 기록합니다.

## 1. 적용 완료 항목

1. **공통 프로토콜 v3.0 / PCR3 교차 언어 테스트 벡터 SSOT**
   - 파일: `tests/vectors/protocol_v3_vectors.json`
   - TypeScript(`tests/unit.test.ts::TS-01-04`)와 C++20(`cpp/tests/cpp_v3_test.cpp::testSharedCrossLanguageVectors`)가 동일한 JSON 벡터(SHA-256, HMAC-SHA256, 결정적 봉인 페이로드, EnvelopeV3 HMAC, PCR3 라이선스 키)를 검증합니다.
2. **Express 서버 암호화·라이선스 중복 제거**
   - `server.ts`에 중복 구현되어 있던 `EnvelopeV3`, `sealPayloadV3`, `unsealPayloadV3`, `canonicalSigningStringV3`, `buildEnvelopeV3`, `ServerReplayGuard`를 제거하고 `src/utils/protocolV3.ts`를 직접 재사용합니다.
   - `PCR3` 상용 라이선스 발급·검증 로직을 `server/licenseVerifier.ts`로 분리했습니다.
3. **미사용 Electron 셸 제거**
   - C++20 Win32 + Microsoft Edge WebView2 전환 이후 참조가 없던 `electron-main.cjs`와 `package.json`의 `electron`, `electron-builder`, `build:exe`, `build` 블록을 정리했습니다.
4. **Inno Setup 6 공통 헤더 분리**
   - `installer_common.ish`를 추가하고 `PowerController.iss` 및 `PowerNetworkScheduler.iss`에서 공통 메타데이터 매크로(`MyAppPublisher`, `MyAppURL`, `MyAppCopyright`, 라이선스·아이콘 경로)를 공유합니다.
5. **CMake 단일 빌드 그래프 옵션 추가**
   - `cpp/CMakeLists.txt`에 `LANGUAGES C CXX` 및 선택적 `BUILD_NATIVE_DLLS` 옵션을 추가해 Windows 환경에서 12종 커스텀 네이티브 DLL을 C++20 호스트와 동일한 CMake 그래프에서 빌드할 수 있도록 했습니다. 링크 라이브러리는 `scripts/build_packages.py`와 동일합니다.
6. **프런트엔드·서버·네이티브 모듈화 기반 마련**
   - 카운트다운/최종 10초 펄스·경고 오버레이·연장 클램핑 순수 로직: `src/utils/timerHelpers.ts`
   - 재사용 가능한 전체화면 최종 경고 오버레이: `src/components/FinalWarningOverlay.tsx`
   - 재사용 가능한 전체화면 세션 잠금 오버레이: `src/components/DesktopSessionLockOverlay.tsx`
   - 재사용 가능한 사용권·오픈소스 고지 모달: `src/components/LicenseTermsModal.tsx` (`src/App.tsx`의 데스크톱/웹 중복 모달 통합)
   - 웹·데스크톱 환경설정 모달 분리: `src/components/WebSettingsModal.tsx` (`src/App.tsx`에서 분리), `src/components/DesktopSettingsModal.tsx` (`src/components/DesktopAppView.tsx`에서 분리)
   - 데스크톱 보조 창 분리: `src/components/DesktopTopToolbar.tsx` (통합 상단 툴바/업데이트 배너), `src/components/DesktopSharedScheduleWindow.tsx` (`ApplySharedSchedules.exe`), `src/components/DesktopDeviceControllerWindow.tsx` (`DeviceController.exe`), `src/components/DesktopNetworkSchedulerWindow.tsx` (`PowerNetworkScheduler.exe`) (`src/components/DesktopAppView.tsx`에서 분리)
   - 데스크톱 상태 훅·규칙/테마 유틸리티 분리: `src/hooks/useDesktopController.ts`, `src/utils/desktopHelpers.ts` (`src/components/DesktopAppView.tsx`에서 분리)
   - 데스크톱 메인 창 탭 분리: `src/components/DesktopControlTab.tsx` (간편 제어 탭), `src/components/DesktopSchedulerHistoryTabs.tsx` (스케줄/동작 기록 탭), `src/components/DesktopSettingsTab.tsx` (환경 설정 탭) (`src/components/DesktopAppView.tsx`에서 분리)
   - 웹 대시보드 타이머 탭·공통 저전력 배터리 경고 토스트 분리: `src/components/WebTimerControlTab.tsx`, `src/components/LowBatteryWarningToast.tsx` (`src/App.tsx`에서 분리 및 데스크톱/웹 중복 토스트 통합)
   - 웹 대시보드 테마 설정 및 탐색기 셸(헤더·로그·상태바) 분리: `src/utils/themeConfigs.ts`, `src/components/WebExplorerHeader.tsx`, `src/components/WebLogsTab.tsx`, `src/components/WebExplorerFooter.tsx` (`src/App.tsx`에서 분리)
   - 시스템·배터리 텔레메트리 및 상용 v3.0 보안/라이선스/ReplayGuard 상태 훅 분리: `src/hooks/useSystemTelemetry.ts`, `src/hooks/useCommercialSecurity.ts` (`src/App.tsx`에서 분리)
   - 웹 안전 모니터(정각 알림·시작 작업 점검·저전력 경고·유휴 자동 잠금)·포맷 유틸 분리: `src/hooks/useWebSafetyMonitors.ts`, `src/utils/webPowerHelpers.ts` (`src/App.tsx`에서 분리, 미사용 레거시 핸들러 정리)
   - UX 공용 순수 헬퍼 모듈 신설·확장: `src/utils/uxHelpers.ts` (상대 시간·ETA 포맷, 빠른 예약 타깃, 규칙/로그 검색·필터, 컴팩트 위젯 주요 동작 판별, 중복 예약 정렬, 설정 미저장 변경 감지; `tests/unit.test.ts::TS-17, TS-19, TS-21` 검증)
   - OS 데스크탑 상단 알람 시계 오버레이·헬퍼·Win32 호스트 모듈: `src/components/TopRightAlarmClock.tsx`, `src/utils/alarmClockHelpers.ts`, `cpp/src/win32_webview2_host.cpp`(`DesktopClockWndProc`), `cpp/src/webview2_rpc_router.cpp`(`sync_desktop_clock`/`get_desktop_clock`) (`TS-18`, `TS-45` 검증)
   - 사용자 확인 기반 셀프 업데이트 헬퍼 모듈: `src/utils/updateHelpers.ts` (자동 확인·건너뛴 버전 영속화·진행 단계 라벨; `TS-20` 검증)
   - Python/Inno Setup 스크립트 생성기 서브 모듈: `src/utils/scripts/pythonScriptTemplate.ts`, `src/utils/scripts/innoSetupTemplate.ts` (`src/utils/scriptGenerators.ts` 배럴 re-export; `tests/scriptGenerators.test.ts::SG-01`~`SG-11` 검증)
   - JSON 백업 스키마·병합 서브 모듈: `src/utils/backup/backupSchema.ts`, `src/utils/backup/backupMerge.ts` (`src/utils/backupHelpers.ts` 배럴 re-export; `tests/backupHelpers.test.ts::BK-01`~`BK-07` 검증)
   - 원형 SVG 카운트다운 진행 링 & 카테고리별·커스텀 빠른 프리셋 필터: `src/components/timer/CountdownProgressRing.tsx`, `src/utils/quickPresets.ts`, `src/components/timer/QuickPresetCategoryFilter.tsx`, `src/components/timer/CustomQuickPresetModal.tsx` (`TS-32`, `TS-33`, `TS-35` 검증)
   - 주간 스케줄 타임라인 & 충돌 감지 뷰: `src/utils/scheduleTimeline.ts`, `src/components/scheduler/WeeklyScheduleTimeline.tsx` (`TS-36` 검증)
   - 관제 호스트 그룹 요약 & 태그 일괄 분류: `src/components/fleet/FleetGroupSummaryStrip.tsx`, `src/utils/fleetRosterUtils.ts` (`TS-37` 검증)
   - 스마트 사전 종료 가드 & 자동 연기 엔진·UI: `src/utils/preShutdownGuards.ts`, `src/hooks/usePreShutdownGuards.ts`, `src/components/timer/PreShutdownGuardCard.tsx`, `src/components/timer/AutoDeferAlertBanner.tsx` (`TS-38`, `BK-08` 검증)
   - 컴팩트 위젯 설정 정제·바운드 검증 유틸: `src/hooks/useCompactWidgetPrefs.ts` (`parseClampedCompactInt`, `sanitizeCompactFont`, `sanitizeCompactDesign`, `TS-34` 검증)
   - Express 라이선스 검증 모듈: `server/licenseVerifier.ts`
   - Express 시스템·보안 매니저 모듈: `server/systemSecurity.ts`
   - Express 네트워크/IPv4/SSRF/MAC/WOL 유틸리티 모듈: `server/networkUtils.ts`
   - Express ECDH P-256 페어링 암호화 모듈: `server/pairingCrypto.ts`
   - Express RFC 6455 WebSocket 프레임 인코더 모듈: `server/wsFrame.ts`
   - Express Fleet 저장 경로 검증·규칙 정규화·대기 큐 유틸리티 모듈: `server/fleetStoreHelpers.ts`
   - Express 로컬 시스템·배터리 상태 수집 모듈: `server/systemStatus.ts`
   - Express LAN 인터페이스·ARP/DNS·병렬 풀·TCP/UDP 전송 모듈: `server/lanTransport.ts`
   - Express LAN TCP 페어링·영구 세션·UDP 비콘 리스너·HWID IP 마이그레이션 모듈: `server/lanListeners.ts` (`server.ts`에서 분리)
   - Express Fleet Control Tower·상용 라이선스 REST 라우터 모듈: `server/fleetRoutes.ts` (`server.ts`에서 분리)
   - Express `/ws/fleet` RFC 6455 WebSocket 업그레이드·CSWSH 방어 핸들러 모듈: `server/wsUpgrade.ts` (`server.ts`에서 분리)
   - Fleet CSV·스케줄 프로필·호스트/페어링/큐/원격 규칙 매핑 유틸리티 모듈: `src/utils/fleetRosterUtils.ts` (`src/components/LabNetworkFleetPanel.tsx`에서 분리)
   - Fleet 실시간 WebSocket/C++ RPC·일괄 제어·WOL·대역 스캔 상태 훅: `src/hooks/useLabNetworkFleet.ts` (`src/components/LabNetworkFleetPanel.tsx`에서 분리)
   - Fleet 5종 접이식 드로어 컴포넌트: `src/components/FleetAddHostDrawer.tsx`, `src/components/FleetRangeScannerDrawer.tsx`, `src/components/FleetDiscoveryDrawer.tsx`, `src/components/FleetQueueDrawer.tsx`, `src/components/FleetRemoteRulesDrawer.tsx` (`src/components/LabNetworkFleetPanel.tsx`에서 분리)
   - Fleet 상단 툴바·필터 바 및 좌측 호스트 매트릭스·우측 원격 제어 레일 컴포넌트: `src/components/FleetTopToolbar.tsx`, `src/components/FleetHostMatrix.tsx`, `src/components/FleetCommandRail.tsx` (`src/components/LabNetworkFleetPanel.tsx`에서 분리)
   - C++20 12대 네이티브 DLL 로더·하드웨어 제어 모듈: `cpp/src/native_hardware_suite.cpp` (`cpp/src/win32_webview2_host.cpp`에서 분리, `CMakeLists.txt`·`build_packages.py`·`test:cpp` 반영)
   - C++20 크로스플랫폼 시스템 텔레메트리 모듈: `cpp/include/pc_v3/system_telemetry.hpp`, `cpp/src/system_telemetry.cpp` (`cpp/src/win32_webview2_host.cpp`에서 분리)
   - C++20 포터블 트레이 상태 문구 포맷터 모듈: `cpp/include/pc_v3/tray_formatter.hpp`, `cpp/src/tray_formatter.cpp` (`cpp/src/win32_webview2_host.cpp`에서 분리)
   - C++20 WebView2 JSON-RPC 라우터 모듈: `cpp/src/webview2_rpc_router.cpp` (`cpp/src/win32_webview2_host.cpp`에서 분리)

## 2. 레거시 Python GUI 유지 정책

아래 파일들은 **v3.0 주력 실행기(C++20 Win32 + WebView2 + React UI)**가 아닌 **레거시 Tkinter 런타임 및 패키징 참조본**입니다. `build.bat`, `scripts/sync_version.py`, `.github/workflows/ci.yml` 호환성을 위해 당분간 루트에 보존하되 신규 기능 개발은 TypeScript + C++20에만 집중합니다.

- 레거시 데스크톱 GUI (신규 기능 추가 동결): `main.py`, `network_scheduler.py`, `ui_modern.py`, `native_bridge.py`, `installer.py`, `schedule_share_builder.py`
- 활성 유지보수 스크립트: `scripts/sync_version.py`, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`

## 3. 후속 단계 로드맵 (점진적 분리 권장)

- **UI 모놀리스 주요 분리 완료**: `src/App.tsx`(`useSystemTelemetry`, `useCommercialSecurity`, `useWebSafetyMonitors`, `webPowerHelpers`, `themeConfigs`, `WebExplorerHeader`, `WebLogsTab`, `WebExplorerFooter`), `src/components/DesktopAppView.tsx`, `src/components/LabNetworkFleetPanel.tsx`의 핵심 탭·설정 모달·네트워크 드로어/레일 분리 완료 (잔여 세부 핸들러만 점진 정리)
- **C++ 호스트 핵심 분리 완료**: `cpp/src/win32_webview2_host.cpp`에서 `NativeHardwareSuite`, `system_telemetry`, `tray_formatter`, `webview2_rpc_router` 분리 완료 (약 2,503줄 → 약 1,490줄)
- **Batch → PowerShell/Python 통합**: `build_cpp.bat`을 `scripts/build_packages.py --cpp-only` 얇은 래퍼로 통합 완료 (`clean_release_assets.bat` 포함); `build.bat` 및 `Register_Firewall_Rules.bat`은 레거시 패키징 호환 유지
- **C DLL의 C++ 전환 완료 (12/12)**: 기존 `native/*.c` 8종(`disk_flush_native`, `low_level_input_idle_native`, `power_exec_native`, `power_core_native`, `sys_power_hook`, `commander_ping_scanner`, `net_beacon_engine`, `schedule_crypto`)을 모두 `extern "C"` ABI를 유지한 채 RAII·`std::atomic`·`std::vector`·`std::array` 기반 `.cpp`로 통합 완료 (`CMakeLists.txt`·`build_packages.py`·`build.bat` 반영)
