# 🚀 GitHub 원클릭 자동 업로드 및 실시간 릴리스 배포 가이드

본 프로젝트는 **GitHub Releases 기반 실시간 자동 업데이트 시스템** 및 **동적 버전 추출 파이프라인(Single Source of Truth)**을 탑재하여, 코드를 푸시할 때마다 항상 최신 버전 태그와 연동되어 배포됩니다.

---

## 📌 공식 계정 및 원격 저장소 정보

| 항목 | 설정값 | 설명 |
| :--- | :--- | :--- |
| **GitHub 계정 (Username)** | **`AhBiYout-all`** | 사용자 GitHub 계정 ID (Owner) |
| **Git 작성자 이름 (Author)** | **`AhBiYout-all`** | Git 커밋 시 기록되는 공식 사용자 표시명 |
| **Git 등록 이메일 (보안 전용)** | **`ahbiyout-all@users.noreply.github.com`** | 🔒 개인정보 완벽 보호 & 스팸 봇 차단 공식 이메일 |
| **원격 저장소 (Remote URL)** | `https://github.com/AhBiYout-all/PowerController.git` | GitHub 원격 저장소 주소 |
| **기본 브랜치 (Default Branch)** | `main` | 기본 메인 배포 브랜치 |
| **현재 앱 버전 (Dynamic Version)** | **`v3.6.1`** | `package.json`에서 자동 파싱 (Single Source of Truth) |

---

## 🏷️ 소프트웨어 버전 관리(Semantic Versioning) 3단계 원칙

본 프로젝트는 **Semantic Versioning 2.0.0 (MAJOR.MINOR.PATCH)** 규약에 따라 변경 규모에 맞춰 3단계로 명확히 분리하여 버전을 관리합니다:

$$\mathbf{MAJOR}.\mathbf{MINOR}.\mathbf{PATCH}$$

1. **1️⃣ MAJOR (X.0.0)**:
   - **하위 호환성 파괴 (Breaking Changes)** / 대규모 아키텍처 및 통신 프로토콜 개편
   - 승격 시 MINOR, PATCH를 `0`으로 리셋 (예: `v1.9.0` ➔ `v2.0.0`)
2. **2️⃣ MINOR (x.Y.0)**:
   - **하위 호환성 100% 유지** / 신규 주요 기능(Features), 독립 편의 도구, UI 대규모 모듈 추가
   - 승격 시 PATCH를 `0`으로 리셋 (예: `v2.8.0` ➔ `v2.9.0`)
3. **3️⃣ PATCH (x.y.Z)**:
   - **하위 호환성 100% 유지** / 버그 수정(Fixes), 핫픽스, 텍스트 교정, 스타일 미세 조정, 리소스 최적화
   - PATCH 번호만 1 증가 (예: `v2.9.0` ➔ `v2.9.1`)

---

## 🔄 코드 수정 시 "버전 정보 자동 연동" 메커니즘

1. **버전 단일 원천 (Single Source of Truth)**:
   - `package.json`의 `"version"` 필드가 앱 전체의 기준 버전이 됩니다.
   - 프로젝트 내 일괄 동기화 도구 `python scripts/sync_version.py`가 있어 `src/types.ts`, `cpp/` 헤더 및 엔트리포인트, `native/firewall_native.cpp`, `index.html`, `public/manifest.json`, `PowerController.iss`, `PowerNetworkScheduler.iss`, `Register_Firewall_Rules.bat`, `build_cpp.bat`, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `scripts/build_all_platforms.bat`, `.github/workflows/release.yml`, `docs/PATCHNOTES.md`, `docs/patch_notes.md`, `README.md`의 버전을 한 번에 동기화합니다.
2. **원클릭 Git 동기화 & 태그 관리**:
   - GitHub 태그(`vX.Y.Z`)와 `package.json` 버전이 일치할 때 `.github/workflows/release.yml` 또는 수동 `git tag vX.Y.Z && git push origin vX.Y.Z` 명령으로 공식 릴리스가 트리거됩니다.
3. **GitHub Actions 자동 빌드 및 릴리스 (`.github/workflows/release.yml`)**:
   - 코드 또는 버전 태그가 푸시되면 GitHub Windows Runner에서 **Microsoft.Web.WebView2 NuGet SDK + CMake C++20 빌드(`PowerController.exe`, `PowerNetworkScheduler.exe`)**, **9대 핵심 네이티브 DLL**, 및 **Inno Setup 6 정식 설치 프로그램(.exe)**을 즉시 컴파일하고 [GitHub Releases 페이지](https://github.com/AhBiYout-all/PowerController/releases)에 자동 등록합니다!

---

## 🚀 GitHub Releases 기반 "실시간 자동 업데이트 시스템"

1. **웹 대시보드 실시간 업데이트 배너 (`GitHubUpdateBanner.tsx`)**:
   - 앱 구동 시 GitHub Releases API(`https://api.github.com/repos/AhBiYout-all/PowerController/releases/latest`)를 실시간 호출.
   - 현재 실행 중인 앱 버전과 GitHub 상의 최신 태그 버전을 비교.
   - 신규 릴리스 감지 시 **상단 그라디언트 알림 바** 및 **상세 패치 내역 모달**이 표시되며, 원클릭으로 최신 PC 설치/실행 프로그램을 다운로드할 수 있습니다.
2. **C++20 데스크톱 앱 (`SelfUpdater`) 실시간 조회 및 승인 설치 엔진**:
   - `PowerController.exe`와 `PowerNetworkScheduler.exe` 내장 `SelfUpdater`가 시작 시 및 업데이트 버튼 클릭 시 GitHub Releases에서 자기 역할에 맞는 인스톨러(`PowerController_Setup_*.exe` 또는 `PowerNetworkScheduler_Setup_*.exe`)를 조회하고 사용자 명시적 동의 후 PE/SHA-256 검증을 거쳐 무중단 업데이트합니다.

---

## 💻 PC (Windows) 공식 릴리스 에셋 (Release Assets - 이중 인스톨러 전용)

GitHub Releases에는 사용자가 용도에 따라 안전하게 선택 설치할 수 있도록 **Inno Setup 6 기반 공식 설치 프로그램 2종(`PowerController_Setup_v3.6.1.exe`, `PowerNetworkScheduler_Setup_v3.6.1.exe`)만 빌드 및 배포**됩니다:

| 파일명 | 종류 | 내용 및 특징 |
| :--- | :--- | :--- |
| **`PowerController_Setup_v3.6.1.exe`** | **일반 사용자용 설치 프로그램** | C++20 Win32+WebView2 공식 설치 마법사 (`%ProgramFiles%\PowerController`, `%LOCALAPPDATA%\PowerController`)<br>• 베이지 기본 860×630 간편 유틸리티 UI (OS 데스크탑 상단 시계 오버레이 & 설정 탭 내 연결 승인/해제 포함)<br>• 제어판 등록, 방화벽 예외 자동 등록(TCP 9988/9989, UDP 9985/9986), 무인 설치(`/VERYSILENT`, `/CLEAN=1`) |
| **`PowerNetworkScheduler_Setup_v3.6.1.exe`** | **관리자용 50대 관제 설치 프로그램** | C++20 Win32+WebView2 50대 네트워크 관제 타워 (`%ProgramFiles%\PowerNetworkScheduler`, `%LOCALAPPDATA%\PowerNetworkScheduler`)<br>• 좌측 50대 좌석맵 + 우측 고정 제어 패널 2단 분할<br>• LAN 자동 탐지(P-256 ECDH+SAS), TCP `9989` 상시 세션, 오프라인 대기 큐, 원격 규칙·타이머 동기화, `PCR3` 라이선스 |

* 불필요한 임시 압축 파일이나 비공식 패키지를 제거하고 오직 신뢰할 수 있는 **정식 인스톨러(.exe) 1개만 깔끔하게 제공**합니다.
* 모바일(스마트폰/태블릿)에서는 웹 브라우저 접속을 통해 모바일 반응형 원격 리모컨(PWA)으로 실시간 PC 전원 제어가 가능합니다.

---

## 🛠️ 버전 동기화 및 GitHub 릴리스 배포 실행 방법

1. `package.json`의 `"version"`을 SemVer 2.0.0 규칙에 맞게 올린 뒤 `python scripts/sync_version.py`를 실행해 전 컴포넌트 버전을 동기화합니다.
2. 변경 사항을 검토하고 커밋한 뒤 `git push origin main` 및 버전 태그(`git tag v3.6.1 && git push origin v3.6.1`)를 푸시합니다.
3. GitHub Actions가 클라우드에서 C++20 Windows 실행파일(`.exe`), 9대 핵심 DLL, Inno Setup 6 설치 프로그램을 자동 빌드하고 Releases 페이지에 등록을 완료합니다.
4. 구형 릴리스 에셋 정리가 필요하면 `python scripts/clean_github_release_assets.py` 또는 `clean_release_assets.bat`을 실행합니다.
