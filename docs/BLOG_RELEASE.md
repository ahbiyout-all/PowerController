# [구글 블로그 배포용 문서] PowerController 공식 릴리즈 포스팅

> 본 문서는 **구글 블로그(Blogger: https://ahbiyoutvibe.blogspot.com/)** 포스팅 전용 규격 가이드라인(지정 섹션 순서: 제목 → 본문 → 업데이트 → 앱 그림 → 다운로드 → 버전정보 → 시스템 요구 사항 → 제작자 및 공식 채널 안내 → 전체 업데이트(이전 기록 모두) → 추천 태그)에 맞춰 작성 및 관리되는 공식 배포 문서입니다.

---

## 1. 제목 (Title)

**[공식 배포] PowerController v3.6.3 Commercial - C++20 Win32 + WebView2 스마트 사전 종료 가드 · OS 데스크탑 상단 시계 오버레이 & 50대 원격 관제 타워 (v3.0 암호화/HWID 라이선스)**

---

## 2. 본문 (Body)

안녕하세요, **PowerController** 공식 개발자 **AhBiYout**입니다.

기존 레거시 구조를 정리하고 **네이티브 C++20 Win32 + Microsoft Edge WebView2 하이브리드 아키텍처**로 전면 고도화한 데 이어, 상용 v3.0 암호화 통신 규약·HWID 라이선스 인증, **실측 CPU·프로세스 기반 스마트 사전 종료 가드(자동 연기)**, **OS 데스크탑 상단 독립 시계 오버레이**, 및 **전수 자아성찰 보안/RBAC/동기화 하드닝**까지 완벽히 다듬은 **PowerController v3.6.3 Commercial** 정식 버전을 배포합니다.

PowerController는 **초경량 C++20 Win32 코어와 9대 핵심 순수 창작 C++ 네이티브 DLL**, 그리고 **모던 WebView2 대시보드**를 결합하여 설계된 차세대 상용 스마트 전원 관리·관제 솔루션입니다.

### 🌟 핵심 주요 기능
- **⚡ 6대 핵심 전원 관리 모드**: 시스템 종료(Shutdown), 다시 시작(Reboot), 절전 모드(Sleep), 화면 끄기(Monitor Off), 로그아웃(Sign out), 사운드 알람(Alarm) 지원
- **🏫 50대 컴퓨터실 통합 원격 관제 (`Lab Fleet 50` & `PowerNetworkScheduler`)**: 5/8/10열 좌석 배치 그리드 뷰와 상세 목록 뷰 상호 전환, IP 대역 스캔 및 RFC-4180 CSV 좌석 일괄 등록, 24스레드 병렬 전송·실패 PC 원클릭 재시도, 교시별 프로필 일괄 배포, 순차 Wake-on-LAN(WOL) 기상 및 15초 실시간 생존·타이머 폴링 지원
- **🌐 브라우저/OS 언어 자동 감지(`KO`/`EN`) & 실시간 다국어 전환**: 첫 방문 시 사용자 브라우저/OS 언어를 자동 감지(수동 전환 및 `Auto Reset` 지원)하여 웹 대시보드, 데스크톱 네이티브 뷰, 독립형 네트워크 스케줄러 및 Win32 트레이 메뉴를 즉시 변환
- **🎨 4대 테마(베이지/화이트/그레이/다크) & 고대비 가독성**: 밝은 테마에서도 텍스트가 묻히지 않는 고대비 시인성 극대화 및 데스크톱 창·설정 모달·위젯 전면 동기화
- **🎛️ 직관적 UI & 빠른 프리셋**: 다중 선택 컨트롤 풀다운 메뉴, 사용자 정의 빠른 프리셋(`CustomQuickPresetModal`, 최대 24개), 7일 × 24시간 주간 타임라인 및 중복 시각 충돌 감지 뷰(`WeeklyScheduleTimeline`) 지원
- **📌 2종 상단 고정 컴팩트 위젯 & OS 데스크탑 독립 알람 시계 오버레이**: 웹 대시보드용 2종 스타일(`standard`, `minimal_bar`) 상단 고정 위젯과 Windows 작업표시줄·바탕화면 상단에 직접 렌더링되는 **Win32 네이티브 독립 시계 오버레이**(폰트 4종/색상/배경/불투명도/위치 3종/드래그/예약 카운트다운 표시 지원) 탑재
- **🔔 Web Audio & 네이티브 차임벨 사운드 엔진**: `classic` / `urgent` 2종 경보 테마, 정각 웨스트민스터 차임, 상황별 사운드 믹서 및 0~100% 볼륨·원클릭 음소거 지원
- **📊 실시간 배터리 텔레메트리 & 스마트 절전**: OS 실측 배터리 잔량·AC 전원 상태·방전 예측 시간 계산, 15% 이하 지속 경고 토스트 및 20% 이하 위젯 저전력 모드
- **🛡️ 9대 핵심 순수 창작 저수준 C++ 네이티브 DLL**: 서브프로세스 없는 Win32 네이티브 전원 실행(`PowerExecNative`), 하드웨어 웨이크업 타이머(`PowerCoreNative`), 락프리 링버퍼 네트워크 엔진(`NetBeaconEngine`), 방화벽 COM 직결(`FirewallNative`), 32스레드 병렬 ICMP/ARP 스캐너(`CommanderPingScannerNative`), 논블로킹 TCP ACK 디스패처(`CommanderTcpDispatcherNative`), 커널 전원 훅(`SysPowerHook`), 암호화 엔진(`ScheduleCrypto`), 유휴 시간 정밀 감지(`LowLevelInputIdleNative`) 탑재
- **⚡ 실행 중인 앱 강제 종료 플래그 (`/f`) 기본 적용 & 레지스트리 사전 동기화**: 미저장 알림 창으로 인한 종료 멈춤 현상을 원천 방지하고, `RegFlushKey(HKEY_CURRENT_USER)` 안전 가드를 통해 100% 무인 전원 집행 보장

---

## 3. 업데이트 (Updates - v3.6.3 Commercial)

최신 **v3.6.3 Commercial** 버전의 핵심 도약 및 무결성 개선 사항입니다:

1. **v3.6.3 전수 자아성찰 보안·RBAC·페어링 하드닝 & 상태 동기화 안정화 (`2027-01-01`)**
   - `pair_confirm` 승인 시 상태/만료/HWID/공개키 엄격 검증, 마지막 `admin` 강등 차단 및 계정 변경 시 세션 무효화·본인 변경 자동 로그아웃, 감사 로그 호출자 사전 캡처 및 CSV 수식 인젝션 방어 적용.
   - WebView2/오버레이 스테일 클로저 ref 보강, `soundEngine.previewPlay` 미리듣기 전환, 설정 부분 저장 `baselineRef` 갱신, `isSelf` 미변경 시 리렌더 차단 및 `POST /api/fleet/host` 중복 HWID 병합 시 온라인 프로브 텔레메트리 보존.
2. **v3.6.2 한글 호스트명 UTF-8 복구 & 실사용 물리 LAN 단일 관제 (`2026-12-29`)**
   - Windows `GetComputerNameExW`/`GetNameInfoW` UTF-8 변환 및 가상 NIC(`WSL`/`Hyper-V`/`VirtualBox`/`VMware`/`Docker`/`Loopback`) 필터링으로 한글 깨짐과 동일 HWID 중복 행 문제 해결.
2. **v3.6.0 OS 데스크탑 상단 시계 오버레이 & v3.5.0 저효율 코드 슬림화 (`2026-12-28`)**
   - `ClockOverlaySettingsModal`과 Win32 `DesktopClockWndProc`를 연동해 Windows 바탕화면 최상단에 시계·날짜·예약 카운트다운(`timer_text`) 오버레이를 독립 렌더링.
   - 실환경 적용성이 낮던 구형 보조 모듈(`DeviceController`, `PowerSimulator`, `BatteryHistoryChart`, `SmartAdvisor`, `scriptGenerators`, `/api/license/demo-key`, 저효율 보조 DLL 3종)을 정리해 **9대 핵심 DLL + 실측 텔레메트리 중심의 초경량 프로덕션 구조** 완성.
3. **Commercial Protocol v3.0 (`proto_ver: "3.0"`) & 엄격 `ReplayGuard` (`±300s / 600s TTL`)**
   - 구버전 평문/미서명 패킷 원천 차단, `[16B Salt][32B HMAC][XOR Cipher]` 봉인, Canonical HMAC-SHA256 서명, NTP 미세 오차를 수용하는 UTC `±300s` 허용 및 `600s TTL`·`8,192`-슬롯 논스 리플레이 방어 적용.
4. **HWID 바인딩 상용 라이선스 엔진 (`PCR3`) & 좌석 수 제한**
   - 장치 HWID(`PC30-...`) 기반 오프라인 서명 키 검증으로 Trial(5대) · Pro(50대) · Enterprise(무제한) 제어 쿼터 강제.
5. **동일 PC 자동 연동 · LAN P-256 ECDH+SAS 페어링 · TCP `9989`/`9990` 상시 세션 & 원격 동기화**
   - 동일 PC에서는 `shared_local_secret.dat`로 별도 키 복사 없이 자동 연동되며, 원격 LAN PC는 **[LAN 자동 탐지]**(TCP `9990`) 후 `PowerController` 설정 화면의 **4자리 SAS 승인**으로 안전하게 연결·해제(해제/시크릿 회전 시 활성 세션 즉시 차단)할 수 있습니다.
   - **TCP `9989` 상시 양방향 세션** 및 `/ws/fleet` WebSocket(CSWSH·RFC 6455 방어 적용)으로 오프라인 PC 부팅 시 대기 명령 전달, 스케줄 원격 조회·동기화, 타이머 원격 제어 지원.
6. **스마트 사전 종료 가드 · 실측 CPU/프로세스 자동 연기 (`2026-12-24`~)**
   - Windows `CreateToolhelp32Snapshot`/`tasklist`·POSIX `/proc`/`ps` 실측 OS 실행 프로세스 텔레메트리와 **사전 종료 가드(`PreShutdownGuardCard`)**로 작업 보호 및 자동 연기(`+5m`/`+10m`/`+15m`) 지원. (`TS-01`~`TS-53` 단위 테스트 **122/122**, API 통합 **8/8**, C++20 **13/13** 통과)

---

## 4. 앱 그림 (Application Image)

![PowerController Official Emblem Logo](https://raw.githubusercontent.com/AhBiYout-all/PowerController/main/PowerController.png)

*▲ PowerController 공식 풀-프레임 네온 사이언 엠블럼 로고 및 아이콘 디자인*

---

## 5. 다운로드 (Download)

Windows 전용 공식 인스톨러 설치 파일은 GitHub 공식 릴리즈 저장소에서 안전하게 바로 다운로드하실 수 있습니다.

- 📥 **일반 사용자용 설치 파일 (PowerController)**:  
  **[PowerController_Setup_v3.6.3.exe 다운로드](https://github.com/AhBiYout-all/PowerController/releases/download/v3.6.3/PowerController_Setup_v3.6.3.exe)**

- 🏫 **관리자용 50대 관제 설치 파일 (PowerNetworkScheduler)**:  
  **[PowerNetworkScheduler_Setup_v3.6.3.exe 다운로드](https://github.com/AhBiYout-all/PowerController/releases/download/v3.6.3/PowerNetworkScheduler_Setup_v3.6.3.exe)**

- 🌐 **GitHub 공식 릴리즈 배포 페이지**:  
  [https://github.com/AhBiYout-all/PowerController/releases/tag/v3.6.3](https://github.com/AhBiYout-all/PowerController/releases/tag/v3.6.3)

- 📦 **GitHub 공식 소스코드 저장소**:  
  [https://github.com/AhBiYout-all/PowerController](https://github.com/AhBiYout-all/PowerController)

> **💡 무인 자동 설치 (사내 일괄 배포 관리자용 CLI 옵션)**:  
> `PowerController_Setup_v3.6.3.exe /VERYSILENT /NORESTART`

---

## 6. 버전정보 (Version Information)

| 항목 | 상세 정보 |
| :--- | :--- |
| **소프트웨어 명칭** | **PowerController Commercial** |
| **최신 배포 버전** | **v3.6.3** (Semantic Versioning 2.0 준수) |
| **네이티브 아키텍처** | C++20 Win32 COM + Microsoft Edge WebView2 + 9 Pure Custom Core DLLs |
| **빌드 패키지** | Inno Setup 6 공식 인스톨러 |
| **설치 파일명** | `PowerController_Setup_v3.6.3.exe` · `PowerNetworkScheduler_Setup_v3.6.3.exe` |
| **라이선스** | Commercial License (`PCR3` HWID-Bound) + MIT Open Source Notice |
| **단일 버전 원천** | `package.json` (`v3.6.3`) 기준 전 컴포넌트 100% 일치 |

---

## 7. 시스템 요구 사항 (System Requirements)

| 하드웨어 / 소프트웨어 | 최소 사양 | 권장 사양 |
| :--- | :--- | :--- |
| **운영체제 (OS)** | Microsoft Windows 10 (64-bit) | Microsoft Windows 11 (64-bit) 최신 빌드 |
| **프로세서 (CPU)** | Intel Core i3 / AMD Ryzen 3 이상 (1.5 GHz) | Intel Core i5 / AMD Ryzen 5 이상 |
| **메모리 (RAM)** | 2 GB RAM 이상 | 4 GB RAM 이상 |
| **디스크 저장 공간** | 100 MB 이상의 여유 디스크 공간 | 250 MB 이상의 여유 디스크 공간 |
| **디스플레이 해상도** | 1024 x 768 이상 | 1920 x 1080 (Full HD) 이상 |
| **네트워크 환경** | 단독 PC 구동 시 오프라인 가능 | 원격 관제 및 자동 업데이트 확인 시 로컬 LAN / 인터넷 필요 |
| **권한 요구사항** | 일반 사용자 권한 실행 가능 (방화벽 등록 및 설치 시 UAC 관리자 권한) | 관리자 권한 (사내 원격 방화벽 자동 구성용) |

---

## 8. 제작자 및 공식 채널 안내 (Developer & Official Channels)

- 👨‍💻 **개발자**: **AhBiYout**
- 🐙 **GitHub 공식 계정**: **AhBiYout-all** ([https://github.com/AhBiYout-all](https://github.com/AhBiYout-all))
- 📂 **프로젝트 저장소**: **PowerController** ([https://github.com/AhBiYout-all/PowerController](https://github.com/AhBiYout-all/PowerController))
- 📝 **공식 기술 블로그 (Blogger)**: **AhBiYout Vibe** ([https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/))
- 🏢 **소속사**: **(주)청운정보시스템 (Cheongun Information System Co., Ltd.)**
- 🌐 **소속사 공식 웹사이트**: **[https://www.cisnet.co.kr/](https://www.cisnet.co.kr/)**

---

## 9. 전체 업데이트(이전 기록 모두) (Historical Changelog)

PowerController의 첫 릴리즈부터 현재까지의 전체 누적 패치 이력입니다:

### [v3.6.3] - 2027-01-01 (전수 자아성찰 Deep Audit · 보안/RBAC/페어링 하드닝 & 상태 동기화 수정)
- **보안 · RBAC · 감사 로그**: `pair_confirm` 상태/만료/HWID/공개키 검증, 마지막 `admin` 강등 차단 및 계정 수정 시 세션 무효화·본인 변경 자동 로그아웃, 감사 로그 호출자 사전 캡처, CSV 수식 인젝션 방어, `/api/fleet/rules`·`/api/fleet/poll` `viewer` 권한 가드 적용.
- **프런트엔드/서버 안정성**: 스테일 클로저 ref 보강, `soundEngine.previewPlay` 전환, 설정 부분 저장 `baselineRef` 갱신, `isSelf` 미변경 시 배열 재할당 방지, 중복 HWID 병합 시 온라인 프로브 텔레메트리 보존, 일시정지 남은 시간/고유 ID/복사 타이머 정리/`localStorage` 오류 보호 (`122/122` 단위 · `8/8` API · C++20 `13/13`).

### [v3.6.2] - 2026-12-29 (MSVC C++20 빌드 패치 · 데스크톱 시계/웹 idle 상태 동기화 & Master Key UX 보강)
- **MSVC C++20 `std::min` 빌드 수정**: `win32_webview2_host.cpp` `static_cast<int>(sz.cx)` 명시적 캐스팅 적용.
- **DesktopClockOverlay · Web idle 동기화**: `sync_timer_state` 호출 시 데스크톱 상단 시계 카운트다운/동작 즉시 반영 및 취소·만료 시 `'idle'` 스케줄 리셋.
- **라이선스 & 문서 정합성**: `POWERCONTROLLER_MASTER_KEY` 운영자 키 입력 UI 보강 및 9대 핵심 DLL 문서 전면 동기화.

### [v3.6.0] - 2026-12-28 (OS 데스크탑 상단 독립 알람 시계 오버레이)
- **Win32 네이티브 데스크탑 상단 시계 오버레이**: `ClockOverlaySettingsModal` 및 `DesktopClockWndProc` 신설(4종 폰트·위치 3종·색상·불투명도·드래그·타이머 표시).

### [v3.5.0] - 2026-12-27 (아키텍처 슬림화 & 실효성 감사 반영)
- **저효율 보조 모듈·DLL 3종 정리**: `DiskFlushNative`/`AudioDimmerNative`/`DisplayDdcNative`, `PowerSimulator`, `BatteryHistoryChart`, `SmartAdvisor`, `scriptGenerators`, `/api/license/demo-key` 제거 및 **9대 핵심 DLL** 체제 전환(`RegFlushKey` 폴백).

### [v3.4.0] - 2026-12-26 (컴포넌트/C++ 모듈 분리 리팩토링 & ReplayGuard `±300s` 표준화)
- **React·Express·C++20 대규모 모듈 분리**: `LabNetworkFleetPanel`, `win32_webview2_host.cpp`, `server.ts` 역할별 모듈 분리 및 ReplayGuard `±300s / 600s TTL` 적용.

### [v3.2.0] - 2026-12-24 (스마트 사전 종료 가드 · 실측 CPU/프로세스 자동 연기)
- **실측 OS 프로세스·CPU 텔레메트리 통합**: `PreShutdownGuardCard` 자동 연기 및 연장(`+5m`/`+10m`/`+15m`) 배너 구축.

### [v3.1.0] - 2026-12-23 (커스텀 빠른 프리셋 · 주간 타임라인/충돌 뷰 · 관제 그룹/태그/지연 배지)
- **커스텀 빠른 프리셋 & 주간 스케줄 타임라인**: 최대 24개 사용자 정의 프리셋(`CustomQuickPresetModal`) 웹·데스크톱·컴팩트 위젯 교차 동기화 및 7일 × 24시간 주간 타임라인·충돌 감지 뷰(`WeeklyScheduleTimeline`) 추가.
- **관제 그룹·태그·지연 배지 & 마이크로 인터랙션**: `POST /api/fleet/host/meta` 일괄 분류, 클릭형 그룹 요약 스트립, 태그 필터, 실시간 지연 등급 배지 및 `prefers-reduced-motion` 준수 CSS 인터랙션 적용.

### [v3.0.0] - 2026-12-10 (Commercial Release · C++20 전면 전환 · TCP `9989` 상시 세션 · 전수 감사 반영)
- **C++20 Win32 + WebView2 하이브리드 전면 전환**: 클라이언트(`PowerController.exe`)·네트워크 관제(`PowerNetworkScheduler.exe`) 양측을 독립 인스톨러와 초경량 C++20 네이티브 바이너리로 완전 분리.
- **동일 PC 자동 연동 · LAN P-256 ECDH+SAS 페어링 · TCP `9989` 상시 세션**: 별도 키 복사 없는 동일 PC 자동 연동 및 원격 4자리 SAS 승인, 오프라인 대기 명령 자동 전달, 원격 규칙 조회·동기화 및 실시간 타이머 원격 제어 구축.
- **일반 사용자 UX 개편 · 실측 데이터 완결 · 보안 하드닝**: 일반 사용자 앱 베이지 기본 `860×630` 4탭 유틸리티, 50대 네트워크 관제 2단 분할, 가짜 데이터/모의 지연 전면 제거, Canonical HMAC-SHA256, `ReplayGuard`, OS CSPRNG 시크릿 저장소, 서버/C++ 전용 `PCR3` 라이선스 검증, LAN IPv4 SSRF 가드 및 `/ws/fleet` CSWSH 방어 적용.

### [v2.9.2] - 2026-11-26
- **50대 컴퓨터실 통합 원격 제어 타워 & 개별 디바이스 제어판**: 5/8/10열 좌석 배치 그리드/목록 뷰 전환, IP 대역 스캔, RFC-4180 CSV 일괄 매핑, 24스레드 병렬 전송 및 실패 재시도, 교시별 프로필 배포, 순차 WOL, OS 언어 자동 감지(`KO`/`EN`) 구축.
- **12대 순수 창작 네이티브 DLL (`PowerExecNative.dll` 신설) & 전수 감사 패치**: Win32 네이티브 전원 실행(`PowerExecNative.dll`) 추가, COM GUID 정밀 복원(`AudioDimmerNative`/`FirewallNative`), LoaderLock/스레드 핸들 안전성, 엄격한 Base64 패딩 검증 및 32스레드 병렬 ICMP/ARP 스캐너 완비.
- **Inno Setup 6 표준 6단계 설치 흐름 & 프로그램 추가/제거 정식 등록**: 실행 앱 강제 종료 → 삭제/덮어쓰기 질의 → 라이선스 → 설치(12대 DLL 개별 전개) → 바탕화면 바로가기 체크 → 앱 실행 순서 및 Windows 제어판 정식 등록.
- **브라우저/OS 언어 자동 감지(`KO`/`EN`) · 4대 테마 고대비 · 2차 전수 감사(Deep Audit) 안정화**: React 카운트다운/배터리 리스너 정리, Tk 백그라운드 스레드 마샬링, iFrame 안전 토스트 전환, `package.json` 단일 버전 원천(`v2.9.2`) 및 빌드 스크립트 경로 정합성 확보.

### [v2.9.1] - 2026-10-09
- **GitHub Releases 기반 실시간 자동 업데이트**: 인앱 버전 비교 및 다운로드 팝업(`UpdateModal`) 연동.
- **제작자 및 공식 채널 표준화**: AhBiYout, AhBiYout-all, CISNet, 구글 블로그 전면 동기화.
- **개인정보 및 보안 보호 (PII Shield)**: Git Commit Author 규격화 및 개인정보 누출 차단.
- **GitHub Actions CI/CD 공식 규격 준수**: Node.js 22 LTS 전환 및 Inno Setup 6 자동 빌드 워크플로 구축.
- **Inno Setup 설치 마법사 엔지니어링**: 폴더 풀림 개별 파일 설치, 기존 앱 감지/삭제/덮어쓰기 질의, 무인 설치 스위치, Windows Defender 방화벽 무음 사전 등록(메인, 커맨더 및 포트 9988/9985/9986).
- **풀다운/드롭다운 UI 정돈 시스템**: 다중 선택 컨트롤(전원 모드, 지연 프리셋, 스케줄 타입, 위젯 디자인)을 깔끔한 풀다운으로 통합.
- **컴팩트 위젯 부드러운 애니메이션**: 페이드인 & 스케일 트랜지션 모션 탑재.
- **7대 Pixabay 사운드 테마 & 데스크톱 사운드 스튜디오**: 볼륨 슬라이더, 상황별 사운드 믹서, 정각 차임벨 연동.
- **Recharts 기반 60분 배터리 차트**: 실시간 방전 추세 및 잔여 시간 예측 엔진.
- **11대 순수 창작 저수준 C/C++ 네이티브 DLL 아키텍처 완성**: `DiskFlushNative`, `AudioDimmerNative`, `DisplayDdcNative`, `LowLevelInputIdleNative`, `CommanderTcpDispatcherNative`, `CommanderPingScannerNative` 신규 추가.

### [v2.9.0] - 2026-09-22
- **PowerNetworkScheduler 원격 즉시 실행 제어(Immediate Power Actions)**: 대상 PC 즉시 종료(`Shutdown Now`), 즉시 다시시작(`Reboot Now`) 지원.
- **이중 보안 확인 팝업**: 관리자 실수 방지 확인 다이얼로그 및 비인가 토큰 변조 원천 차단.
- **원격 스케줄러 10대 자주 쓰는 제목 프리셋 탑재**: 심야 자동 종료, 퇴근 시간 전원 끄기 등 원클릭 스마트 자동 채우기.
- **메인 및 커맨더 수신 엔진 동기화**: TCP 9988 및 UDP 9985 양방향 즉시 제어 처리.

### [v2.8.1] - 2026-09-19
- **메인 & 커맨더 Windows 방화벽 규칙 사전 무음 등록 체계 구축**: UAC 경고 팝업 사전 차단 및 원클릭 방화벽 등록기(`Register_Firewall_Rules.bat`) 배포.
- **메인 화면 체크박스 2열 대칭 분할 레이아웃**: 가로폭 475px 최적화 및 시각적 답답함 해소.
- **폰트 크기 최하 10pt 일괄 상향 및 팝업창 자동 크기 조절(Auto-fit)** 구현.

### [v2.8.0] - 2026-09-16
- **배포 인스톨러 Inno Setup 6 전격 전환**: LZMA2 고압축 솔리드 엔진, 네이티브 다국어 설치 마법사.
- **Windows 제어판 공식 등록 및 클린 언인스톨**: 프로그램 추가/제거 정식 등록 및 완벽한 파일 정리.
- **무인 자동 설치(Silent Install) 스위치 지원**: `/SILENT`, `/VERYSILENT`, `/NORESTART` 엔터프라이즈 배포 플래그 지원.
- **Windows 실행 파일 속성 '자세히(Details)' 탭 메타데이터 완전 주입**: 한국어/영어 OS 완벽 매핑.

### [v2.7.0] - 2026-09-16
- **데스크톱 앱 APPDATA 영구 저장 경로 격리 (`%APPDATA%\PowerController`)**: Program Files 권한 에러 및 설정 초기화 문제 원천 해결.
- **미니 위젯 5종 테마 및 동적 리빌드 엔진**: 네온 링, 사이버 HUD, 슬림 바, 레트로 LED, 클린 카드 실시간 전환.
- **매 시 정각 웨스트민스터 차임벨 소리 & 알림 (Hourly Chime)** 탑재.
- **부팅 시 오늘의 예약 작업 자동 점검 및 브리핑 모달 (Startup Tasks Alert)** 추가.

### [v2.6.0] - 2026-09-14
- **실행 중인 프로그램 강제 종료 플래그 (`force_close` / `/f`) 기본 활성화**: 미저장 프로세스로 인한 전원 차단 지연/정지 방지.
- **개발 서버 포트 충돌 방지 및 멀티 포트 환경 구축**: `server.ts` 포트 스왑 지원.

### [v2.5.0] - 2026-09-12
- **컴팩트 위젯 맞춤 커스터마이저 및 실시간 슬라이더 제어**: 가로 너비, 시계/타이머 글자 크기 조절.
- **환경설정 변경 사항 안전 버퍼링 트랜잭션 (Confirm / Cancel)** 도입.
- **스케줄러 사용자 경험 강화**: 기본 전원 행동 지정 및 타임스탬프 원클릭 부착.

### [v2.4.0] - 2026-07-10
- **스케줄러 예약 알람 (Alarm) 행동 완전 통합**.
- **예약작업 전 알림 대기시간 (Grace Warning Duration) 커스텀 제어**: 최소 5초~최대 5분 조절.
- **CLI 기반 무인설치 엔진 도입** 및 Windows 제어판 공식 게시자 정보 표준화.

### [v2.3.0] - 2026-07-08
- **새로운 전원 제어 행동 '예약 사운드 알람(Alarm Mode)' 전격 도입**.
- **반복 챠임벨 및 직관적인 핑크/로즈 테마 경보 모달 설계**.
- **다국어 자동 번역 매핑 보강**.

### [v2.2.0] - 2026-07-08
- **스케줄러 폼 실시간 시각 유효성 피드백 (Visual Validation Cues) 도입**: 오류 필드 적색 하이라이트 및 실시간 초기화.

### [v2.1.0] - 2026-07-06
- **스케줄 공유 배포기 빌더(`schedule_share_builder.py`) 완전 자동화 및 실시간 업데이트**.
- **공유 배포기 생성 위치 '내 문서' 이관 및 자동 폴더 열기**.
- **상단 고정 미니창 현재 시각 표시부 2.5배 확대**.
- **트레이 최소화 백그라운드 루프 최적화 (CPU 점유율 0%)**.

### [v2.0.0] - 2026-06-28 (MAJOR 릴리즈)
- **네트워크 원격 스케줄 전송/수신 서브시스템 탑재**: LAN IP / 포트 9988 기반 무선 규칙 배포 및 백그라운드 리스너 구축.

### [v1.1.0] - 2026-06-28
- **스마트 언인스톨러 통합 빌드 프로세스**: 파일 잠금 해결, 바로가기/레지스트리 정리, 인앱 라이선스 고지서.

### [v1.0.0] - 2026-06-20 (MAJOR 최초 릴리즈)
- **PowerController 하이브리드 자동 전원 컨트롤러 최초 공식 릴리즈**.
- Fluent 다크, 모던 그레이, 클래식 베이지 3종 테마 및 비프/신스/오르골 오디오 피드백 지원.

---

## 10. 추천 태그 (Recommended Tags)

> **구글 블로그(Blogger) 라벨 정책 준수 안내**: 해시태그(`#`) 기호를 제외한 콤마(,) 구분형 순수 키워드 형태로 구성 (구글 블로그는 라벨 등록 시 `#` 기호가 포함되면 URL 인코딩 및 태그 분류 오류를 유발하므로 순수 단어로 입력해야 합니다). 한글/영어 혼합 구성, 총 18개 (20개 이하 요건 충족), 콤마 포함 총 163자 (200글자 이내 요건 완벽 충족).

PowerController, PC종료예약, 윈도우자동종료, 전원스케줄러, 원격종료, 원격제어, 다국어자동감지, 컴퓨터자동종료, 윈도우11, 타이머, 절전모드, 시스템종료, InnoSetup, WindowsTimer, AutoShutdown, WakeOnLAN, AhBiYout, 청운정보시스템
