# PowerController v3.6.3 Commercial
> **Windows 시스템 전원 자동 제어 유틸리티 & C++20 50대 사내망 원격 관제 타워**  
> **Smart PC Auto Power Utility & 50-PC Network Remote Control Tower (Win32 + WebView2)**

---

## 📌 제작자 및 공식 채널 안내 (Author & Official Channels)

| 구분 | 정보 | 링크 / 주소 |
| :--- | :--- | :--- |
| **개발자 (Author)** | **AhBiYout** | - |
| **GitHub 계정** | **AhBiYout-all** | [https://github.com/AhBiYout-all](https://github.com/AhBiYout-all) |
| **공식 GitHub 저장소** | **PowerController** | [https://github.com/AhBiYout-all/PowerController](https://github.com/AhBiYout-all/PowerController) |
| **공식 구글 블로그** | AhBiYout Tech Blog | [https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/) |
| **소속사 (Affiliation)**| (주)청운정보시스템 (Cheongun Information System Co., Ltd.) | [https://www.cisnet.co.kr](https://www.cisnet.co.kr) |

---

## ✨ 핵심 기능 요약 (Core Features)

1. **앱 완전 분리 및 목적별 UX 최적화 (`PowerController.exe` vs `PowerNetworkScheduler.exe`)**:
   - **일반 사용자용 `PowerController.exe`**: 최초 실행 시 베이지(Beige) 기본 테마·860×630 표준 유틸리티 창으로 구동되며, 4개 핵심 탭(`간편 제어`, `반복 스케줄`, `동작 기록`, `환경 설정`)에 집중하고 설정 탭에서만 원격 연결 승인(SAS)/해제를 간단히 제공.
   - **관리자용 `PowerNetworkScheduler.exe`**: 좌측 50대 좌석맵/목록 + 우측 고정 제어 패널 2단 분할로 LAN 자동 탐지·P-256 페어링(TCP `9990`), TCP `9989` 상시 양방향 세션, 오프라인 대기 큐 자동 전달, 원격 스케줄 규칙 조회/동기화, 실시간 타이머 정지/재개/취소, 24스레드 병렬 배치 및 다중 NIC 순차 WOL을 통합 운영.
2. **Commercial Protocol v3.0 (`proto_ver: "3.0"`) · P-256 ECDH 페어링 · 상시 세션 & 실시간 허브**:
    - `[16B Salt][32B HMAC][XOR Cipher]` 봉인, Canonical HMAC-SHA256 서명, `±300s` UTC 및 `8192`-슬롯 논스 `ReplayGuard`로 v2.9.x 구버전·재전송·변조 차단.
    - 동일 PC(`shared_local_secret.dat`) 자동 연동, 원격 PC용 임시 NIST P-256 ECDH + 4자리 SAS 승인 페어링(`isAllowedPairingOp` 스코프 제한 · 전용 TCP `9990`), 런타임 CSPRNG 시크릿(`site_secret.dat`), 시크릿 회전 시 활성 세션 즉시 차단, LAN 전용 IPv4 SSRF 가드(`isAllowedLanIpv4`), `/ws/fleet` CSWSH·RFC 6455 방어, 서버/C++ 네이티브 전용 `PCR3` HWID 라이선스 분리 적용.
3. **GitHub Releases 기반 사용자 확인 후 셀프 업데이트 (`SelfUpdater`)**:
   - `https://api.github.com/repos/AhBiYout-all/PowerController/releases/latest` 실시간 조회 후 각 앱 전용 공식 인스톨러(`PowerController_Setup_*.exe` / `PowerNetworkScheduler_Setup_*.exe`)만 필터링·PE/SHA-256 검증(릴리스 노트 해시 자동 삽입·교차 오염 방지)·서명된 GitHub CDN 리다이렉트(`&` 쿼리 파라미터·최대 4096자)·WinHTTP 프록시/TLS 1.2+1.3·COM STA 실행 및 명시적 사용자 승인 후 설치하며, 시작 시 자동 확인 및 버전 건너뛰기/초기화 제어 지원.
4. **9대 핵심 순수 창작 저수준 C/C++ 네이티브 DLL 엔진 (`PowerExecNative.dll` 포함)**:
   - 외부 런타임 의존성 없는 순수 C99/C++/Win32 COM 기반 9대 핵심 DLL 및 C++20 `NativeHardwareSuite` 탑재 ([상세 아키텍처](./docs/pure_custom_dll_architecture.md), [C ABI 명세서](./docs/dll_specification.md)).
5. **OS 데스크탑 상단 알람 시계 오버레이 · 스마트 사전 종료 가드 · 커스텀 프리셋 · 주간 타임라인 · 관제 그룹/태그/지연 배지**:
   - Windows 데스크톱(`PowerController.exe`) 실행 시 앱 내부가 아닌 OS 데스크탑 상단 최상위 오버레이(`HWND_TOPMOST` / GDI 더블버퍼링 · 트레이 상주 유지 · 드래그/더블클릭 복원/우클릭 메뉴)로 동작하는 독립 알람 시계(브라우저 미리보기에서는 화면 최상단 바 동작), 원형 SVG 카운트다운 진행 링(`CountdownProgressRing`), 카테고리별·사용자 정의 커스텀 빠른 프리셋(최대 24개), 웹·데스크톱 7일 × 24시간 주간 스케줄 타임라인 & 충돌 뷰, 관제 그룹 요약 스트립·태그 필터·지연 배지, **실측 OS 프로세스·CPU·네트워크·디스크 I/O 기반 스마트 사전 종료 가드 & 자동 연기 배너(`PreShutdownGuardCard`, `AutoDeferAlertBanner`, Backup Schema v1 `preShutdownGuards`)**를 탑재하며, **v3.5.0 정리·경량화**로 레거시 Python/Tkinter 스택·중복 창·데모 키 발급·가짜 잠금 오버레이를 제거했습니다.
6. **브라우저/OS 언어 자동 감지(`KO`/`EN`) · 4대 테마 · 2종 컴팩트 위젯 · 4종 폰트**:
   - 베이지(`beige`, 초기 기본값), 다크(`dark`), 그레이(`gray`), 화이트(`white`) 4종 테마, 핵심 2종 플로팅 위젯(`standard`, `minimal_bar`, 구버전 백업 자동 호환), 4종 실용 폰트 선택지(`font-sans`, `font-segoe`, `font-malgun`, `font-mono`) 지원.
7. **단일 출처 버전 동기화 (Single Source of Truth, SSOT)**:
   - `package.json`의 버전(`3.6.3`)을 기준으로 TypeScript, C++20 헤더/업데이터/앱, Python 패키징·릴리스 스크립트, `build_cpp.bat`, `.github/workflows/release.yml`, `index.html`, `manifest.json`, 2종 `.iss`, 패치노트(`docs/PATCHNOTES.md`, `docs/patch_notes.md`), `README.md`를 자동 동기화 (`scripts/sync_version.py`).
8. **Inno Setup 6 표준 6단계 설치 마법사 & 방화벽 무음 사전 등록**:
   - `%LOCALAPPDATA%\PowerController` / `%LOCALAPPDATA%\PowerNetworkScheduler` UAC 안전 격리, 프로그램 추가/제거 정식 등록, `/SILENT`/`/VERYSILENT`/`/CLEAN=1`, Windows Defender 방화벽(`PowerController v3.6.3`, TCP 9988/9989/9990, UDP 9985/9986) 자동 등록·정리.
9. **경량 Web Audio 사운드 엔진 & 원클릭 음소거**:
   - 핵심 2종 사운드 테마(`classic`, `urgent`, 구버전 백업 `classic` 자동 호환) 및 헤더/툴바 Mute All 토글 지원.

---

## 🛠️ 개발 및 빌드 환경 (Build & Development)

### 1. 전제 조건 (Prerequisites)
- **Node.js**: v22 LTS (권장) 또는 v24 (GitHub Actions Runner EOL 대응)
- **Python**: v3.11 이상
- **Inno Setup**: v6.2 이상 (`ISCC.exe` 시스템 PATH 등록)

### 2. 로컬 실행 (Run Locally)
```bash
# 의존성 패키지 설치
npm install

# 개발 서버 실행
npm run dev
```

### 3. Windows 공식 설치 파일 패키징 (Build Windows Installers)
```bash
# C++20 바이너리 + WebView2 UI + 9대 핵심 DLL + Inno Setup 6 이중 인스톨러 빌드
npm run build
build_cpp.bat
python scripts/build_packages.py
```
* 빌드 결과물 (`release_assets/`):
  * `PowerController_Setup_v3.6.3.exe` (일반 사용자용 전원 제어 에이전트)
  * `PowerNetworkScheduler_Setup_v3.6.3.exe` (관리자용 50대 네트워크 관제 타워)

---

## 🚀 GitHub 태그 기반 릴리스 배포 (Tag Release & CI)

`package.json` 버전을 기준으로 전체 파일을 동기화한 뒤 버전 태그를 푸시하면 GitHub Actions가 공식 릴리스를 자동 생성합니다:

```bash
python3 scripts/sync_version.py
git tag v3.6.3 && git push origin main v3.6.3
```

* **파이프라인 동작 과정**:
  1. `scripts/sync_version.py`가 `package.json`을 기준으로 TypeScript, C++20, Inno Setup, CI 워크플로, 패치노트, `README.md`를 일괄 동기화.
  2. 개인정보 및 개인 이메일 유출 사전 점검 (`AhBiYout-all <ahbiyout-all@users.noreply.github.com>` 규격 적용).
  3. GitHub Actions(`.github/workflows/release.yml`)가 Node.js 22 LTS + WebView2 SDK 환경에서 C++20 바이너리·9대 핵심 DLL·Inno Setup 인스톨러를 빌드해 SHA-256 체크섬과 함께 GitHub Releases에 등록합니다.

---

## 📄 라이선스 (License)

Copyright (c) 2026 **AhBiYout**. All rights reserved.  
본 소프트웨어는 [MIT License](docs/LICENSE_ko.txt)에 따라 자유롭게 사용 및 배포할 수 있습니다.
