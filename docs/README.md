# PowerController 공식 문서 저장소 (Documentation Hub)

본 디렉토리(`docs/`)는 **PowerController v3.6.3 Commercial**의 C++20 Win32+WebView2 하이브리드 아키텍처, v3.0 암호화 통신 규약, HWID 라이선스 모델, 9대 핵심 순수 창작 DLL 명세 및 상세 패치 노트를 보관하는 종합 기술 문서 저장소입니다.

---

## 📚 문서 색인 (Documentation Index)

| 문서명 | 파일 링크 | 주요 내용 및 대상 |
| :--- | :--- | :--- |
| **버전 관리 정책 (Versioning Policy)** | [`versioning_policy.md`](./versioning_policy.md) | **Semantic Versioning 2.0.0 (MAJOR.MINOR.PATCH) 3단계 원칙** 및 Single Source of Truth 동기화 규칙 |
| **패치 노트 (핵심 요약)** | [`PATCHNOTES.md`](./PATCHNOTES.md) | v2.9.0~v3.6.3 Commercial 주요 릴리즈 핵심 변경 사항 및 감사 패치 요약 |
| **패치 노트 (전체 이력)** | [`patch_notes.md`](./patch_notes.md) | v1.0.0부터 최신 v3.6.3까지 전체 버전별 기능 추가 및 버그 수정 상세 기록 |
| **실행 로드맵 & 검증 게이트** | [`ROADMAP.md`](./ROADMAP.md) | v3.6.3 Commercial 구현 인벤토리(`TSK-*`), 전수 감사 이력 및 6대 검증 게이트 현황 |
| **공식 릴리스 블로그 가이드** | [`BLOG_RELEASE.md`](./BLOG_RELEASE.md) | 공식 Blogger 배포용 10단계 표준 릴리즈 포스트 및 다운로드 안내 |
| **GitHub 배포 & CI/CD 가이드** | [`GITHUB_GUIDE.md`](./GITHUB_GUIDE.md) | GitHub 태그 릴리스 파이프라인, 동적 버전 연동(`scripts/sync_version.py`), GitHub Actions CI/CD 자동 릴리즈 |
| **사용자 가이드 (User Manual)** | [`user_guide.md`](./user_guide.md) | 일반·관리자 사용자를 위한 기능 안내 (타이머, 사전 종료 가드, 데스크탑 상단 알람 시계, 스케줄러, 시스템 트레이, 위젯, 동일 PC 연동/SAS 페어링, 원격 동기화, PWA) |
| **설치 및 패키징 가이드 (Installation)** | [`installation_guide.md`](./installation_guide.md) | CMake + Inno Setup 6 이중 인스톨러 컴파일, WebView2 SDK 번들링, 방화벽·무인 설치/제거 안내 |
| **개발자 가이드 (Development)** | [`development.md`](./development.md) | C++20 Win32+WebView2 하이브리드 아키텍처, `/cpp/` 코어, JSON-RPC·`/ws/fleet` 브리지 및 Vite 개발 환경 |
| **아키텍처 통합·모듈화 가이드** | [`architecture_consolidation.md`](./architecture_consolidation.md) | 다중 언어 SSOT 정리, 프런트엔드/서버/C++20 모듈 분리 현황 및 레거시 스택 정리 이력 |
| **테스트 시나리오 & 검증 명세** | [`test_scenarios.md`](./test_scenarios.md) | `TS-01`~`TS-53` · `BK-01`~`BK-12` 단위/API/C++20/Python 유틸리티 검증 매트릭스 (`122/122` 단위 테스트, `8/8` API 검증, C++20 `13/13`) |
| **순수 창작 DLL 명세서 (DLL Specification)** | [`dll_specification.md`](./dll_specification.md) | 9대 핵심 순수 창작 DLL C ABI 인터페이스, `PowerExecNative` 및 C++20 `NativeHardwareSuite` 바인딩 명세 |
| **순수 창작 DLL 아키텍처 (DLL Architecture)** | [`pure_custom_dll_architecture.md`](./pure_custom_dll_architecture.md) | 9대 핵심 순수 창작 네이티브 C/C++ DLL 아키텍처, 동작 원리, 전수 감사 수정 및 컴파일 매트릭스 |
| **보안 가이드라인 (Security Guidelines)** | [`security_guidelines.md`](./security_guidelines.md) | Commercial v3.0 HMAC-SHA256 봉투, P-256 ECDH+SAS 페어링, `ReplayGuard(±300s)`, CSWSH/SSRF/마스터 키 방어 및 HWID 라이선스 지침 |
| **네트워크 스케줄러 프로토콜 명세 (AI-Ready)** | [`network_scheduler_protocol.md`](./network_scheduler_protocol.md) | Commercial Protocol v3.0 (`proto_ver: "3.0"`), TCP `9988`/`9989`/`9990`·UDP `9986`/`9985`·WOL, P-256 페어링·큐 동기화 명세 |
| **작업 로그 및 로드맵 (WorkLog)** | [`WorkLog.md`](./WorkLog.md) | C++20 Commercial 전환·전수 자아성찰(Deep Audit)·경량화/보안 정비 작업 기록 및 핵심 DLL 로드맵 완수 이력 |
| **데스크톱 문제 해결 가이드** | [`desktop_troubleshooting_guide.md`](./desktop_troubleshooting_guide.md) | WebView2 런타임/캐시 UAC 문제 해결, `%LOCALAPPDATA%` 격리, CMake/`build_cpp.bat`(`build_packages.py --cpp-only`) 재컴파일 절차 |
| **강제 종료 가이드 (Force Close Guide)** | [`force_close_guide.md`](./force_close_guide.md) | C++20 `PowerExecNative`/React 강제 종료 플래그(`/f`·`EWX_FORCE`) 동작 원리, 기본 활성화 정책 및 안전 수칙 |
| **오픈소스 라이선스 (License)** | [`LICENSE.md`](./LICENSE.md) | MIT 라이선스 및 WebView2·프론트엔드·보조 오픈소스 법적 고지 (`LICENSE_ko.txt`, `LICENSE_en.txt`) |

---

## 🏷️ 소프트웨어 버전 관리 3단계 원칙 (Semantic Versioning)

PowerController 프로젝트는 코드 변경의 성격과 규모에 따라 버전을 3단계로 엄격히 분리하여 관리하며, `package.json`을 단일 원천(Single Source of Truth)으로 삼아 전체 구성 요소의 버전을 일괄 동기화합니다:

$$\mathbf{MAJOR}.\mathbf{MINOR}.\mathbf{PATCH}$$

1. **1️⃣ MAJOR (X.0.0)**: 하위 호환성이 깨지는 대규모 아키텍처/데이터 스키마/네트워크 프로토콜 파괴적 변경 (예: `v2.9.2` ➔ `v3.0.0` C++20 Win32+WebView2 & v3.0 암호화 프로토콜 전면 교체)
2. **2️⃣ MINOR (x.Y.0)**: 하위 호환성을 100% 유지하며 새로운 주요 기능(Features), 독립 편의 도구, UI 대규모 모듈 추가 (예: `v2.8.0` ➔ `v2.9.0`)
3. **3️⃣ PATCH (x.y.Z)**: 하위 호환성을 100% 유지하며 버그 수정(Fixes), 핫픽스, 텍스트 교정, 스타일 미세 조정, 리소스 최적화 (예: `v2.9.1` ➔ `v2.9.2`)

* **버전 일괄 동기화 도구**: `python scripts/sync_version.py`
* **GitHub Actions CI/CD 릴리스 파이프라인**: `.github/workflows/release.yml` / `scripts/clean_github_release_assets.py`

---

## 💻 공식 배포 패키지 (Windows PC)

| 플랫폼 | 배포 파일 형태 | 구성 내용 |
| :--- | :--- | :--- |
| 💻 **PC (Windows)** | `PowerController_Setup_v3.6.3.exe`<br>`PowerNetworkScheduler_Setup_v3.6.3.exe` | C++20 Win32+WebView2 상용 바이너리(`PowerController.exe`, `PowerNetworkScheduler.exe`), 독립 Inno Setup 6 인스톨러 2종, WebView2 UI 번들(`dist/`), 9대 핵심 순수 창작 C/C++ 네이티브 DLL 및 방화벽 설정 스크립트 |

* 모바일(스마트폰/태블릿)에서는 웹 브라우저를 통해 실시간 원격 제어 대시보드(PWA)로 접속하여 침대나 외부에서 내 PC를 원격으로 켜고(WOL) 끌 수 있습니다.

---

## 🌐 공식 프로젝트 정보
* **GitHub 원격 저장소**: [https://github.com/AhBiYout-all/PowerController.git](https://github.com/AhBiYout-all/PowerController.git)
* **GitHub 계정 (Owner)**: `AhBiYout-all`
* **공식 사용자 표시명 (Git Author)**: `AhBiYout-all`
* **보안 전용 이메일**: `ahbiyout-all@users.noreply.github.com`
* **공식 블로그**: [https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/)
* **소속사 (Affiliation)**: (주)청운정보시스템 ([https://www.cisnet.co.kr](https://www.cisnet.co.kr)) | **저작권자**: AhBiYout
