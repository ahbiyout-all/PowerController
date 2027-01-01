# PowerController 소프트웨어 버전 관리 정책 (Semantic Versioning Policy)

본 문서는 **PowerController** 프로젝트의 공식 소프트웨어 버전 관리 규약(Versioning Policy)을 정의합니다. 
본 프로젝트는 글로벌 표준인 **Semantic Versioning 2.0.0 (SemVer: MAJOR.MINOR.PATCH)** 체계를 엄격히 준수하여 변경 규모에 맞춰 3단계로 명확히 분리하여 버전을 관리합니다.

---

## 📌 1. 버전 번호 체계 (MAJOR.MINOR.PATCH)

버전 번호는 `X.Y.Z` 형식의 3자리 양의 정수로 표기합니다.

$$\text{Version} = \mathbf{MAJOR}.\mathbf{MINOR}.\mathbf{PATCH}$$

```
   v 3 . 2 . 1
     │   │   └─── PATCH : 하위 호환 버그 수정, 핫픽스, 스타일 교정, 경량 최적화
     │   └─────── MINOR : 하위 호환 신규 기능 추가, UI 컴포넌트 확장, 시스템 모듈 신설
     └─────────── MAJOR : 하위 호환성이 깨지는 대규모 아키텍처 개편, 파괴적 변경
```

---

## 🎯 2. 변경 규모에 따른 3단계 버전 산정 기준

| 단계 (Tier) | 표기 포맷 | 하위 호환성 (Compatibility) | 변경 규모 및 성격 (Scope) | 승격 시 규칙 (Rule) |
| :--- | :--- | :--- | :--- | :--- |
| **1️⃣ MAJOR** | `X.0.0` | **하위 호환성 파괴 (Breaking Changes)** | 대규모 아키텍처 개편, 통신 프로토콜/DB 스키마 파괴적 변경 | MINOR, PATCH를 `0`으로 리셋 |
| **2️⃣ MINOR** | `x.Y.0` | **하위 호환성 100% 보장 (Backward Compatible)** | 새로운 기능(Features) 추가, 신규 UI 모듈/엔진 탑재 | PATCH를 `0`으로 리셋 |
| **3️⃣ PATCH** | `x.y.Z` | **하위 호환성 100% 보장 (Backward Compatible)** | 버그 수정(Fixes), 핫픽스, 텍스트/스타일 교정, 내부 최적화 | PATCH만 +1 증가 |

---

### 1️⃣ MAJOR 버전 (`X.0.0`) - 대규모 아키텍처 및 파괴적 변경
* **정의**: 기존 버전과의 **하위 호환성이 깨지는(Breaking Changes)** 대규모 변경이나 핵심 아키텍처의 전면 전환이 일어날 때 증가합니다.
* **증가 시점 (Triggers)**:
  1. 데이터 저장 스키마의 비호환성 변경 (구버전 설정 파일과 역호환 불가)
  2. 핵심 네트워크 통신 프로토콜의 파괴적 변경 (소켓 프레임 포맷, 암호화 패킷 구조 전면 수정)
  3. 주요 런타임 플랫폼/아키텍처의 전면 전환 (예: CLI 전용 구조에서 하이브리드 GUI+네이티브 C/C++ DLL 엔진 전면 도입)
  4. 기존 핵심 API 또는 CLI 인터페이스가 제거되거나 매개변수 동작 방식이 완전히 바뀔 때
* **승격 규칙**: MAJOR 번호가 증가하면 MINOR와 PATCH 번호는 반드시 `0`으로 초기화됩니다. (예: `v1.9.5` ➔ `v2.0.0`)

---

### 2️⃣ MINOR 버전 (`x.Y.0`) - 신규 기능 및 대규모 모듈 추가
* **정의**: 기존 기능과의 **하위 호환성을 100% 유지하면서 새로운 주요 기능(Features)이나 인터페이스 확장이 추가**되었을 때 증가합니다.
* **증가 시점 (Triggers)**:
  1. 새로운 사용자 인터페이스 모듈/컴포넌트 추가 (예: 상단고정 컴팩트 위젯 커스터마이저 및 데스크탑 시계 오버레이 탑재)
  2. 새로운 독립 편의 기능 추가 (예: 매 정각 알림 차임벨 기능, 부팅/시작 시 오늘 예약 작업 브리핑 모달)
  3. 새로운 전원 제어 모드 및 예약 방식 신설 (예: 알람 모드, 10대 인기 스케줄 스마트 프리셋 통합)
  4. 설정 관리 트랜잭션/버퍼링 로직 신설 (예: 환경설정 취소/적용 안전 분리)
  5. 새로운 배포/설치 도구 탑재 (예: Inno Setup 6 인스톨러 배포 엔진 전환, 독립형 네트워크 스케줄러 기능 확장)
* **승격 규칙**: MINOR 번호가 증가하면 PATCH 번호는 반드시 `0`으로 초기화됩니다. (예: `v2.8.3` ➔ `v2.9.0`)

---

### 3️⃣ PATCH 버전 (`x.y.Z`) - 버그 수정 및 미세 최적화
* **정의**: 기존 기능 및 하위 호환성을 유지하며 **버그 수정(Bug Fixes), 핫픽스, UI 텍스트/라벨 교정, 가벼운 성능 최적화, 사소한 스타일 조정**이 이루어졌을 때 증가합니다.
* **증가 시점 (Triggers)**:
  1. 예외 상황(Error/Crash/Hang) 방지 및 버그 픽스 (예: 원격 무인 설치 시 프로세스 미종료 및 파일 락 멈춤 완벽 해결)
  2. 다국어 번역 문구 교정 및 오탈자 수정 (예: 한국어/영어 라이선스 전문 분리 및 문구 교정)
  3. 간격, 여백, 아이콘 정렬 등 마이너 CSS/UI 스타일 미세 조정
  4. 내부 코드 리팩토링 및 빌드 워크플로 CI/CD 스크립트 인코딩 보정 (외부 기능 동작 및 인터페이스 영향 없음)
* **승격 규칙**: PATCH 번호만 1씩 증가합니다. (예: `v2.9.0` ➔ `v2.9.1`)

---

## 📋 3. 버전 동기화 및 단일 원천 (Single Source of Truth) 프로세스

프로젝트 코드 베이스에 변경사항이 발생하여 버전을 승격할 경우, **`package.json`의 `version` 필드를 단일 원천(Single Source of Truth)**으로 삼아 전체 구성 요소를 일괄 동기화합니다.

```
                  ┌───────────────────────────────┐
                  │ package.json (version: X.Y.Z) │ ◀── Single Source of Truth
                  └───────────────┬───────────────┘
                                  │
          ┌───────────────────────┼───────────────────────┐
          ▼                       ▼                       ▼
┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐
│ C++20 & 빌더      │   │ Inno Setup & CI   │   │ React UI & 문서   │
│ - cpp/apps/*.cpp  │   │ - PowerController │   │ - src/types.ts    │
│ - win32_host.hpp  │   │   .iss / Net.iss  │   │ - index.html      │
│ - self_updater.*  │   │ - build_packages  │   │ - PATCHNOTES/패치 │
└───────────────────┘   └───────────────────┘   └───────────────────┘
```

### 🛠️ 버전 승격 체크리스트
1. **변경 규모 분석**: 발생한 작업이 MAJOR / MINOR / PATCH 중 어느 규모에 해당하는지 결정.
2. **`package.json` 버전 수정**: `version` 필드를 신규 버전 번호로 갱신.
3. **일괄 동기화 스크립트 실행**: `python scripts/sync_version.py`를 통해 모든 코드 및 메타데이터(`package.json`, `src/types.ts`, C++ 앱/`win32_webview2_host.hpp`/`self_updater.hpp`/`.cpp`, `scripts/build_packages.py`/`clean_github_release_assets.py`, `.iss`, `build_cpp.bat`, `.github/workflows/release.yml`, 패치노트, `README.md`, `index.html`/`manifest.json`) 동기화.
4. **`docs/patch_notes.md` & `docs/PATCHNOTES.md` 기록**: 신규 버전 번호, 릴리즈 일자, 변경 내역(Features, Improvements, Fixes) 작성.
5. **GitHub 커밋 & 태그 푸시**: `git tag -a vX.Y.Z` 생성 후 `git push origin main vX.Y.Z`로 GitHub Releases 배포 트리거.

---

## 🔍 4. 버전 릴리즈 히스토리 요약 (Version History)

| 버전 | 분류 (Tier) | 릴리즈 일자 | 핵심 변경 요약 |
| :--- | :--- | :--- | :--- |
| **v3.6.3** | **PATCH** | 2027-01-01 | 전수 자아성찰(Deep Audit Rounds 1~6+) 보안·안정성 하드닝: `pair_confirm` 상태/만료/HWID/공개키 검증, 마지막 `admin` 강등 차단 및 `upsertUser` 세션 무효화/본인 변경 자동 로그아웃, 감사 로그 호출자 사전 캡처, CSV 수식 인젝션 방어, `/api/fleet/rules`·`/api/fleet/poll` `viewer` 권한 가드 및 Bearer 헤더 통일, WebView2/오버레이 스테일 클로저 ref 보강, `soundEngine.previewPlay` 전환 및 설정 부분 저장 `baselineRef` 갱신, `isSelf` 미변경 시 배열 재할당 방지, `POST /api/fleet/host` HWID 병합 프로브 텔레메트리 보존, 일시정지 남은 시간/고유 ID/복사 타이머 정리/`localStorage` 오류 보호 (`122/122` 단위 · `8/8` API · C++20 `13/13`) |
| **v3.6.2** | **PATCH** | 2026-12-29 | 한글 호스트명 UTF-8 깨짐 복구(`GetComputerNameExW`/`GetNameInfoW`·`CP_ACP` 구제·`choosePreferredHostname`) 및 가상/루프백 어댑터(`WSL`/`Hyper-V`/`VirtualBox`/`VMware`/`Docker`/`Loopback`) 필터링, 게이트웨이 연결 물리 NIC 우선 선택, `reported_ip` 세션 라우팅 및 동일 HWID 다중 IP 중복 행 자동 병합(`absorbDuplicateHwidEntries`/`deduplicateRosterByHwid`), `TS-48-01`·C++20 `testUtf8AndActiveLanFiltering` 추가 (`102/102` 단위 · `6/6` API · C++20 `13/13`) |
| **v3.6.1** | **PATCH** | 2026-12-29 | 전수 자아성찰(Deep Audit) & 문서/버전 SSOT 일원화: Win32 `paintDesktopClockOverlay` `std::min(int, long)` MSVC/MinGW 컴파일 오류 수정(`static_cast<int>(sz.cx)`), `sync_timer_state` 호출 시 `DesktopClockConfig` 즉시 동기화, Web 대기(`idle`) 정시 예약 실시간 카운트다운 sync/reset, `POWERCONTROLLER_MASTER_KEY` 상수시간 검증 + Web/Desktop `masterKeyRequired` 조건부 운영자 확인 키 입력 UI, 웹 `TopRightAlarmClock` 규칙 전달, 요일 멀티 선택/빈 제목 검증/클립보드 오류 안내, `9대 핵심 DLL` 문서·패키징 메타데이터 일치화, `TS-47-01`·`TS-08-05` 회귀 테스트 추가 (`101/101` 단위 · `6/6` API · C++20 `12/12`) |
| **v3.6.0** | **MINOR** | 2026-12-29 | 데드 C++ RPC·스텁(`set_always_on_top`, `set_display_brightness`, `set_system_mute`, `setHardwareBrightness`, `setMasterMute`) 및 Eco 밝기 오해 문구 제거, 미사용 npm 패키지(`@google/genai`, `dotenv`, `recharts`) 제거, 컴팩트 위젯(`standard`/`minimal_bar`)·폰트(4종)·중복 푸터 단순화, `PCR3` 공유 비밀키 검증 한계 정직 고지 |
| **v3.5.0** | **MINOR** | 2026-12-29 | 실효성·보안 대규모 정리 & 경량화: 가짜 잠금 오버레이·중복 제어 창·`POST /api/license/demo-key`·공격 시뮬레이션 버튼·레거시 Python/Tkinter 스택·`scriptGenerators`·저가치 컴포넌트 및 3종 DLL(`DiskFlush`/`AudioDimmer`/`DisplayDdc`) 제거(9대 핵심 DLL 정예화), `ReplayGuard` `±300s / 600s TTL` 완화, 사운드 테마 2종 단순화 |
| **v3.4.0** | **MINOR** | 2026-12-28 | 알람 시계 OS 데스크탑 상단 독립 오버레이 전환: Windows 데스크탑(`PowerController.exe`)용 `WS_EX_TOPMOST \| WS_EX_TOOLWINDOW \| WS_EX_LAYERED \| WS_EX_NOACTIVATE` + `SPI_GETWORKAREA` 기반 GDI 더블버퍼 오버레이(트레이 상주 유지·드래그·더블클릭 복원·우클릭 메뉴), 앱 탭 내부 시계 제거, `sync_desktop_clock`/`get_desktop_clock`/`desktop_clock_action` WebView2 양방향 동기화, Web/Desktop 공용 `computeNextAlarmForDesktopClock`, 확장 생명주기·백업 테스트, Backup Schema v1/프로토콜 v3.0 100% 호환 (`TS-18`, `TS-45`, `TS-46`, `BK-11`, `111/111` 단위 · `5/5` API · C++20 `12/12`) |
| **v3.3.3** | **PATCH** | 2026-12-28 | 전수 자아성찰(Deep Audit) 매니페스트 검증·다운로드/모달/브리지/C++20 결함 수정 & `docs/` 일원화: `validateReleaseManifest` 및 `classifyUpdateError`, `UPDATE_STATUS_SYNC_EVENT` Web Settings 실시간 상태/오류 배너, Desktop `checkError`/`manifestWarning` 전달, `Escape` 모달 격리, `assetMissing` 404 URL 차단, 진행률 클램핑, 클립보드 예외/타이머 정리, 오류 메시지 중복 제거, 배너 URL 검증, RPC 키 보호, `self_updater.cpp` 부분 파일 정리/고유 프로브/단일 폴백 UAC 프롬프트, `docs/` 13개 가이드 `v3.3.3` 동기화 (`TS-43`~`TS-44`, `108/108` 단위 · `5/5` API · C++20 `10/10`) |
| **v3.3.2** | **PATCH** | 2026-12-28 | 자동 업데이트 Windows 복원력 강화: Win10 TLS 1.3(`0x2000`) 강제 제거(OS 기본 협상 + TLS 1.2 폴백), `NO_PROXY` 우회 재시도, `isWritableDirectory` 실제 쓰기 프로브, `github-production-release-asset-<hex>.s3.amazonaws.com` 정밀 허용, `checkError` UI 노출 (`TS-42-02`, `106/106`) |
| **v3.3.1** | **PATCH** | 2026-12-27 | 자동 업데이트 서명 CDN `&`/4096자 URL 허용, WinHTTP 프록시/수동 리다이렉트, `ScopedComSta`, `%TEMP%` 폴백, 듀얼 인스톨러 SHA-256 격리, CI `sha256sum` 자동 삽입 (`TS-42-01`, `105/105`) |
| **v3.3.0** | **MINOR** | 2026-12-27 | 네트워크·디스크 유휴 가드 & 실측 OS I/O 텔레메트리(Linux `/proc`, Windows `GetIfTable`/`IOCTL_DISK_PERFORMANCE`), Backup Schema v1/프로토콜 v3.0 하위 호환 (`TS-41`, `BK-10`, `104/104`) |
| **v3.2.1** | **PATCH** | 2026-12-27 | 전수 자아성찰(Deep Audit) 1·2차 결함 수정 및 문서/버전 SSOT 정비: `network_scheduler_main.cpp` `clear` 캐시·커스텀 포트 보존, `power_controller_main.cpp` 재정렬·중복 안전 `rkey` 및 `headless_timer_action` 취소 가능 모달, `win32_webview2_host` `Cancel Action` 버튼/안내, `crypto_v3.cpp` `\uXXXX`/서로게이트 페어 및 `U+FFFD` 정규화, `server/wsUpgrade.ts` RFC 6455 버퍼링/1 MB 상한/제어 프레임 방어, `useWebSettingsDraft` 빈 시크릿 기준값, `useFleetRosterActions` CSV 포트/`is_self`/롤백, `useWebRuntimeSync` 분리(`App.tsx` 614라인), `scripts/sync_version.py` 폴백 `3.2.1` 정합화, `TS-40-01` 추가 및 `npm test` `102/102` · API `5/5` · C++20 `10/10` 통과 |
| **v3.2.0** | **MINOR** | 2026-12-24 | 스마트 사전 종료 가드 & 자동 연기 안전 자동화: 실측 OS 활성 프로세스 텔레메트리(`systemStatus.ts`, `system_telemetry.cpp`), CPU 임계치/보호 앱/자동 연기/최대 횟수 엔진(`preShutdownGuards.ts`, `PreShutdownGuardCard.tsx`, `AutoDeferAlertBanner.tsx`, `FinalWarningOverlay.tsx`), Backup Schema v1 `preShutdownGuards` 호환 확장(`BK-08`), `TS-38`·`TS-39` 검증 |
| **v3.1.0** | **MINOR** | 2026-12-23 | 커스텀 빠른 프리셋(`TS-35`), 주간 스케줄 타임라인 & 충돌 감지 뷰(`TS-36`), 관제 호스트 그룹 요약·태그 필터·실시간 지연 배지(`TS-37`), `prefers-reduced-motion` 준수 마이크로 인터랙션 및 14차 자아성찰 감사(`95/95` 테스트) |
| **v3.0.1** | **PATCH** | 2026-12-22 | 5대 핵심 영역 UX·워크플로 고도화(ETA 표시·빠른 예약·규칙/로그 검색·복제·일괄 제어·미니멀 바 재개·웹 업데이트 연동·감사 로그 복사), 원형 SVG 카운트다운 진행 링(`CountdownProgressRing`), 카테고리별 빠른 프리셋 필터(`quickPresets.ts`), 우측 상단 알람 시계 위젯·상단고정 옵션 정리, Windows 트레이 UTF-8 한글 인코딩 보정, 중복 예약 시각 및 비파괴 알람 우선 실행, 사용자 확인 기반 셀프 업데이트 제어(`updateHelpers.ts`), Schema v1 호환 위젯/타이머 설정 백업 확장·충돌 요약·타임스탬프 파일명 내보내기 및 병합/교체·되돌리기(Undo) 무새로고침 실시간 복원(`backupHelpers.ts`, `useBackupRestoreSync.ts`), `scriptGenerators` (`src/utils/scripts/*`)·`backup` (`src/utils/backup/*`)·UI/훅/서버 모듈 분리 및 전수 ARIA/Escape 접근성 감사, 자가 감사 결함 패치(위젯 설정 범위 검증·영속화, 데스크톱 대기 H/M/S 동기화, Express `CUSTOM_PORT` 가드, C++ `self_updater`/빌드/CI `v3.0.1` SSOT 일체화), `React.lazy`/벤더 청크 분할 최적화, `TS-17`~`TS-34` · `SG-01`~`SG-11` · `BK-01`~`BK-07` 단위 테스트(`92/92`) & 문서/SSOT 동기화 |
| **v3.0.0** | **MAJOR** | 2026-12-16 | 클라이언트·네트워크 관제 C++20 Win32+WebView2 완전 분리 빌드, Commercial v3.0 암호화·ReplayGuard, HWID `PCR3` 라이선스, 동일 PC 자동 연동, P-256 ECDH+SAS 페어링(TCP `9990`), TCP `9989` 상시 세션, 오프라인 대기 큐, 원격 규칙·타이머 동기화, Win32 네이티브 시스템 트레이 & 백그라운드 타이머, `/MT`·`-static` VC 런타임 독립 정적 링크, 12종 네이티브 DLL 전량 연동 및 5~12차 전수 감사 반영 |
| **v2.9.2** | **PATCH** | 2026-10-17 | 개별 디바이스 원격 제어판(`DeviceController`) 신설, 브라우저/OS 언어 자동 감지(`KO`/`EN`) 및 동적 다국어 스크립트 주석 생성, 4대 테마 라이트 모드 고대비 전면 보정, Inno Setup Unpacked Multi-File & 방화벽 무음 등록, 전수 코드 감사(Deep Audit) 안정화 |
| **v2.9.1** | **PATCH** | 2026-09-26 | 원격 무인 설치 시 프로세스 미종료 및 파일 락 멈춤 완벽 해결(다계층 강제 종료 및 `.old_XXXX` 파일 락 우회), 한/영 라이선스 2종 분리, GitHub Actions 자동 빌드 및 릴리즈 파이프라인 완성 |
| **v2.9.0** | **MINOR** | 2026-09-22 | 독립형 원격 스케줄러 `PowerNetworkScheduler.exe` 기능적 업그레이드(원격 대상 PC 즉시 종료/재시작 제어 명령 도입), 10대 인기 스케줄 프리셋 통합 및 스마트 자동 채우기 |
| **v2.8.0** | **MINOR** | 2026-09-16 | Windows 공식 표준 Inno Setup 6 인스톨러 배포 엔진 전환(`PowerController.iss`), LZMA2 솔리드 고압축, 한/영 다국어 마법사, 제어판 언인스톨러 정식 연동 |
| **v2.7.0** | **MINOR** | 2026-09-16 | 데스크톱 앱 APPDATA 영구 저장소 분리(권한 오류 및 설정 미반영 해결), 미니 위젯 5종 테마 및 동적 리빌드 엔진, 정각 웨스트민스터 차임벨, 부팅 시 오늘 작업 브리핑 모달 |
| **v2.6.0** | **MINOR** | 2026-09-14 | 실행 중인 프로그램 강제 종료 플래그(Windows `/f` 파라미터) 기본 활성화 지원, 개발 서버 포트 충돌 방지, 타이머 퀵 토글 바 연동 |
| **v2.5.0** | **MINOR** | 2026-09-12 | 상단고정 위젯 5종 디자인 & 실시간 크기/폰트 커스터마이저, 환경설정 적용/취소 버퍼링, 정각 알림(Hourly Chime), 시작 시 오늘 작업 알림 |
| **v2.4.0** | **MINOR** | 2026-07-10 | 예약 알림 대기시간 커스텀 제어(5초~5분), 스케줄러 알람 모드 통합, CLI 무인설치/무인제거 엔진 도입 |
| **v2.3.0** | **MINOR** | 2026-07-08 | 예약 알람(Alarm Mode) 기능 및 오디오 챠임 시스템 신설 |
| **v2.2.0** | **MINOR** | 2026-07-08 | AdvancedScheduler 폼 실시간 시각 유효성 피드백(Visual Validation Cues) 도입 |
| **v2.1.0** | **MINOR** | 2026-07-06 | 스케줄 배포 빌더 실시간 동기화 & 고가독성 상단 고정창 대형 클록 분리, 백그라운드 캐싱 최적화 |
| **v2.0.0** | **MAJOR** | 2026-06-28 | TCP 소켓 기반 네트워크 원격 스케줄 전송/수신 서브시스템 전격 탑재 (대규모 아키텍처 개편) |
| **v1.0.0** | **MAJOR** | 2026-05-15 | PowerController 로컬 전원 관리 최초 공식 릴리즈 |
