# PowerController 설치 및 패키징 가이드 (Inno Setup 6 Packaging Guide)

본 문서는 **PowerController v3.0.1 Commercial**의 C++20 Win32+WebView2 네이티브 바이너리 컴파일과 **Inno Setup 6** 기반 소프트웨어 패키징, 레지스트리 등록, 무인 설치(Silent Install) 및 클린 언인스톨 파이프라인에 대한 엔지니어링 가이드입니다.

---

## 🛠 1. 배포 패키지 아키텍처 (C++20 CMake + WebView2 + Inno Setup 6)

PowerController v3.0.1 배포 시스템은 C++20 네이티브 컴파일(`build_cpp.bat` / `scripts/build_packages.py`)과 **Inno Setup 6 이중 인스톨러(`PowerController.iss`, `PowerNetworkScheduler.iss`)**를 결합해 초경량 상용 패키징을 제공합니다.

### 🌟 인스톨러 핵심 엔지니어링 특징
1. **극대화된 압축률 (LZMA2/Ultra64 Solid)**: 고효율 압축으로 설치 파일 크기를 최소화하고 고속 전개를 지원.
2. **C++20 Win32+WebView2 & 12대 순수 창작 DLL 통합 전개 (v3.0.1)**:
   - `PowerController_Setup_v3.0.1.exe` (`PowerController.exe`) 및 `PowerNetworkScheduler_Setup_v3.0.1.exe` (`PowerNetworkScheduler.exe`)로 역할별 완전 분리 배포되며, WebView2 UI 번들(`dist\index.html`, `dist\PowerController.png`, `dist\manifest.json`, `dist\assets\`), `WebView2Loader.dll`, `Register_Firewall_Rules.bat`, 한/영 라이선스 문서가 `{app}`에 전개됩니다.
   - **12대 순수 창작 네이티브 DLL 자동 번들링**: `PowerCoreNative.dll`, `NetBeaconEngine.dll`, `FirewallNative.dll`, `SysPowerHook.dll`, `ScheduleCrypto.dll`, `DiskFlushNative.dll`, `AudioDimmerNative.dll`, `DisplayDdcNative.dll`, `LowLevelInputIdleNative.dll`, `CommanderTcpDispatcherNative.dll`, `CommanderPingScannerNative.dll`, `PowerExecNative.dll`이 함께 설치됩니다.
   - **UAC 무충돌 사용자 데이터 분리**: 런타임 설정·`.lic` 라이선스·CSPRNG `site_secret.dat`·`WebView2Cache`·규칙/로스터 JSON은 각각 `%LOCALAPPDATA%\PowerController\` 및 `%LOCALAPPDATA%\PowerNetworkScheduler\`에 저장되므로 `Program Files` 환경에서도 일반 사용자 권한으로 문제없이 동작합니다.
3. **표준 6단계 설치 흐름 & 기존 앱 감지 분기**:
   - `기존 실행 중인 앱 강제 종료` → `기존 설치 감지 시 삭제(클린 설치)/덮어쓰기 질의` → `라이선스 선언(KO/EN)` → `설치 및 프로그램 추가/제거 등록` → `완료 화면 바탕화면 바로가기 체크` → `앱 실행` 순으로 진행 (`unins000.exe`, `UninstallDisplayName`, `Uninstallable=yes` 정식 등록).
4. **Windows Defender Firewall 사전 무음 등록 (`ssPostInstall`)**:
   - **메인(`PowerController.exe`) 및 커맨더(`PowerNetworkScheduler.exe`)**와 v3.0 전용 포트(TCP `9988`, TCP `9989` 상시 세션 허브, TCP `9990` P-256 페어링 허브, UDP `9985`, UDP `9986` LAN 비콘)를 사전에 조용히(`SW_HIDE`) 자동 등록하여 첫 실행 시 보안 경고를 방지합니다.

---

## 🚀 2. 인스톨러 컴파일 및 빌드 방법

### 빌드 전제 조건
* **Windows OS 환경** (Windows 10/11 64-bit, Evergreen Microsoft Edge WebView2 Runtime)
* **Node.js 22 LTS** & **Python 3.11+** (`scripts/build_packages.py` 오케스트레이션용)
* **C++20 툴체인**: Visual Studio 2022 (`cl` + CMake 3.20+) 또는 MinGW-w64 `g++`
* **Microsoft.Web.WebView2 NuGet SDK**: `cpp/third_party/webview2` (또는 `WEBVIEW2_SDK_DIR` 환경변수)
* **Inno Setup 6**: [공식 다운로드 페이지 (https://jrsoftware.org/isdl.php)](https://jrsoftware.org/isdl.php)

### 방법 A: C++20 원클릭 패키징 (`build_cpp.bat` → `scripts/build_packages.py --cpp-only`)
```cmd
npm run build
build_cpp.bat
python scripts/build_packages.py
```
1. `npm run build`가 WebView2용 `dist/index.html`을 생성합니다.
2. `build_cpp.bat` (`scripts/build_packages.py --cpp-only` 래퍼) / `build_packages.py`가 C++20 바이너리(`PowerController.exe`, `PowerNetworkScheduler.exe`) 및 `cpp_v3_test.exe` 검증, 12대 네이티브 DLL을 컴파일·스테이징합니다.
3. `ISCC.exe`가 `PowerController.iss` 및 `PowerNetworkScheduler.iss`를 컴파일해 **`PowerController_Setup_v3.0.1.exe`**와 **`PowerNetworkScheduler_Setup_v3.0.1.exe`**를 생성합니다.

### 방법 B: Inno Setup 컴파일러 CLI 직접 실행
```cmd
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=3.0.1 PowerController.iss
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=3.0.1 PowerNetworkScheduler.iss
```

---

## 📦 3. Inno Setup 6 스크립트 (`PowerController.iss`) 구성 내역

* **`[Setup]` 섹션**:
  * `AppId`: 고유 GUID (`{5A8C9B23-7F12-4D39-8C92-E6B3C0F59871}`) 부여로 중복/충돌 방지.
  * `DefaultDirName={autopf}\PowerController`: 64비트 Windows `C:\Program Files\PowerController` 자동 설치.
  * `Compression=lzma2/ultra64` 및 `SolidCompression=yes`: 최상급 압축 효율.
  * `CloseApplications=force` + `CloseApplicationsFilter=*.exe` + `KillAllPowerProcesses()`: `AppMutex` 블로킹 대신 설치 시작 전 기존 앱 프로세스를 즉시 종료하고 `.old_XXXX` 파일 락 우회로 무인 업그레이드를 보장합니다. (`#define MyAppMutex`: `Global\PowerControllerSingleInstanceMutex_f8908445,PowerController_SingleInstance_Mutex`, `PowerNetworkScheduler.iss`는 `Global\PowerNetworkSchedulerV3Mutex` 별도 사용)
* **`[Languages]` 섹션**: 한국어(`Korean.isl`) 및 영어(`Default.isl`) 내장.
* **`[Tasks]` 섹션**: `desktopicon`(바탕화면 바로가기), `startupicon`(Windows 시작 시 자동 실행).
* **`[Run]` 섹션**: `Flags: nowait postinstall skipifsilent`: 설치 완료 화면에서 바로 실행 옵션 제공.

---

## 🤫 4. CLI 무인 자동 설치 (Silent & Unattended Installation)

사내 망관리자, 그룹 정책(GPO), 또는 배치 스크립트를 통해 사용자 개입 없이 백그라운드에서 자동으로 프로그램을 배포할 수 있습니다.

### 1) 진행 표시줄만 표시하는 자동 설치 (`/SILENT`)
```cmd
PowerController_Setup_v3.0.1.exe /SILENT /NORESTART
```

### 2) 화면 표시가 전혀 없는 완전 무인 설치 (`/VERYSILENT`)
```cmd
PowerController_Setup_v3.0.1.exe /VERYSILENT /NORESTART
```

### 3) 사용자 정의 설치 디렉터리 지정 (`/DIR`)
```cmd
PowerController_Setup_v3.0.1.exe /VERYSILENT /DIR="D:\Tools\PowerController"
```

### 4) 바로가기 및 시작 프로그램 옵션 지정 (`/TASKS`)
```cmd
PowerController_Setup_v3.0.1.exe /VERYSILENT /TASKS="desktopicon,startupicon"
```

### 5) 설치 로그 파일 기록 (`/LOG`)
```cmd
PowerController_Setup_v3.0.1.exe /VERYSILENT /LOG="C:\Temp\powercontroller_install.log"
```

### 6) 기존 버전 완전 삭제 후 무인 클린 재설치 (`/CLEAN=1`)
```cmd
# 기존에 설치된 이전 버전을 백그라운드에서 완전히 삭제 후 깨끗하게 새로 설치
PowerController_Setup_v3.0.1.exe /VERYSILENT /NORESTART /CLEAN=1
```

---

## 🗑️ 5. 클린 언인스톨 및 무인 제거 (Silent Uninstallation)

PowerController가 설치되면 설치 디렉터리에 공식 제거 도구인 **`unins000.exe`**가 자동 생성됩니다.

### 1) 제어판을 통한 일반 제거
* Windows 설정 > 앱 > **설치된 앱** 또는 **제어판 > 프로그램 추가/제거**에서 `PowerController`를 찾아 [제거]를 클릭합니다.

### 2) CLI 무인 자동 제거 (Silent Uninstall)
```cmd
# 대화상자 없이 자동 언인스톨 수행
"C:\Program Files\PowerController\unins000.exe" /SILENT

# 완전 무인 백그라운드 언인스톨 수행
"C:\Program Files\PowerController\unins000.exe" /VERYSILENT
```
언인스톨 시 프로그램 실행 파일, 생성된 임시 파일(`.tmp`), 로그 파일(`.log`)이 완벽하게 제거되며, 사용자의 고유 설정(`%LOCALAPPDATA%\PowerController` / `%LOCALAPPDATA%\PowerNetworkScheduler`)은 보존되어 추후 재설치 시에도 기존 설정을 안전하게 이어서 사용할 수 있습니다.

---

## 🏷️ 6. Windows 파일 속성 '자세히' 탭 메타데이터 명세 (File Properties Details)

Windows 탐색기에서 생성된 실행 파일(`.exe`)을 마우스 우클릭한 후 **[속성] > [자세히]** 탭을 클릭했을 때 표시되는 정식 파일 리소스 메타데이터 명세입니다. 다국어(한국어 1042 / 영어 1033)를 완벽 지원합니다.

### 📌 1) 메인 애플리케이션: `PowerController.exe` (`version_main.txt`)

| 속성 항목 (Property) | 한국어 환경 (041204B0) | 영문 환경 (040904B0) |
| :--- | :--- | :--- |
| **파일 설명 (File description)** | `PowerController - 스마트 시스템 전원 및 자동 종료 예약 제어기` | `PowerController - Smart Shutdown & Power Management Agent` |
| **형식 (Type)** | `응용 프로그램 (.exe)` | `Application (.exe)` |
| **파일 버전 (File version)** | `3.0.1.0` | `3.0.1.0` |
| **제품 이름 (Product name)** | `PowerController - 스마트 시스템 전원 제어기` | `PowerController - Smart Shutdown Agent` |
| **제품 버전 (Product version)** | `3.0.1.0` | `3.0.1.0` |
| **저작권 (Copyright)** | `Copyright (c) 2026 AhBiYout. All rights reserved.` | `Copyright (c) 2026 AhBiYout. All rights reserved.` |
| **언어 (Language)** | `한국어(대한민국)` [0412] / `영어(미국)` [0409] | `English (United States)` / `Korean` |
| **원본 파일 이름 (Original filename)** | `PowerController.exe` | `PowerController.exe` |
| **내부 이름 (Internal name)** | `PowerController` | `PowerController` |
| **회사 (Company)** | `(주)청운정보시스템 (cisnet.co.kr)` | `Cheongun Information System (cisnet.co.kr)` |
| **합법적 상표 (Legal trademarks)** | `PowerController™ (AhBiYout)` | `PowerController is a trademark of AhBiYout.` |
| **설명 / 주석 (Comments)** | `Windows 시스템 전원 자동 종료, 재시작, 절전, 정각 알림(Hourly Chime), 부팅 브리핑, 스케줄러, 상단고정 미니 위젯 5종 테마를 지원하는 C++20 스마트 전원 관리 유틸리티입니다.` | `Smart Windows Power & Shutdown Controller with Mini Widget, Hourly Chime and Scheduler.` |

### 📌 2) Inno Setup 6 설치 관리자: `PowerController_Setup_v3.0.1.exe` & `PowerNetworkScheduler_Setup_v3.0.1.exe`

| 속성 항목 (Property) | 설정 값 (Value) |
| :--- | :--- |
| **파일 설명 (File description)** | `PowerController / PowerNetworkScheduler - C++20 상용 설치 마법사` |
| **형식 (Type)** | `응용 프로그램 (.exe)` |
| **파일 버전 (File version)** | `3.0.1.0` |
| **제품 이름 (Product name)** | `PowerController Commercial Suite` |
| **제품 버전 (Product version)** | `3.0.1.0` |
| **저작권 (Copyright)** | `Copyright (c) 2026 AhBiYout. All rights reserved.` |
| **원본 파일 이름 (Original filename)** | `PowerController_Setup_v3.0.1.exe` / `PowerNetworkScheduler_Setup_v3.0.1.exe` |
| **회사 (Company)** | `(주)청운정보시스템 (https://www.cisnet.co.kr)` |

### 📌 3) 원격 네트워크 스케줄러: `PowerNetworkScheduler.exe` (`version_network.txt`)

| 속성 항목 (Property) | 한국어 환경 (041204B0) | 영문 환경 (040904B0) |
| :--- | :--- | :--- |
| **파일 설명 (File description)** | `PowerController - C++20 50대 원격 네트워크 관제 타워` | `PowerController - C++20 50-PC Network Control Tower` |
| **파일 버전 (File version)** | `3.0.1.0` | `3.0.1.0` |
| **제품 이름 (Product name)** | `PowerNetworkScheduler - 50대 원격 관제 타워` | `PowerNetworkScheduler - Network Control Tower` |
| **제품 버전 (Product version)** | `3.0.1.0` | `3.0.1.0` |
| **저작권 (Copyright)** | `Copyright (c) 2026 AhBiYout. All rights reserved.` | `Copyright (c) 2026 AhBiYout. All rights reserved.` |
| **원본 파일 이름 (Original filename)** | `PowerNetworkScheduler.exe` | `PowerNetworkScheduler.exe` |
| **내부 이름 (Internal name)** | `PowerNetworkScheduler` | `PowerNetworkScheduler` |
| **회사 (Company)** | `(주)청운정보시스템 (cisnet.co.kr)` | `Cheongun Information System (cisnet.co.kr)` |
| **설명 / 주석 (Comments)** | `로컬 네트워크(LAN) 상의 최대 50대+ PC 상태를 실시간 감시하고 v3.0 암호화 전원 제어 및 WOL 기상을 수행하는 C++20 관제 타워입니다.` | `Standalone C++20 tool to monitor, broadcast, and wake power management schedules over local network PCs.` |

### 📌 4) 오프라인 스케줄 주입기: `ApplySharedSchedules.exe` (`version_share.txt`)

| 속성 항목 (Property) | 한국어 환경 (041204B0) | 영문 환경 (040904B0) |
| :--- | :--- | :--- |
| **파일 설명 (File description)** | `PowerController - 원클릭 오프라인 스케줄 공유 주입기` | `PowerController - One-Click Offline Schedule Injector` |
| **파일 버전 (File version)** | `3.0.1.0` | `3.0.1.0` |
| **제품 이름 (Product name)** | `PowerController - 스케줄 주입기` | `PowerController - Schedule Injector` |
| **제품 버전 (Product version)** | `3.0.1.0` | `3.0.1.0` |
| **저작권 (Copyright)** | `Copyright (c) 2026 AhBiYout. All rights reserved.` | `Copyright (c) 2026 AhBiYout. All rights reserved.` |
| **원본 파일 이름 (Original filename)** | `ApplySharedSchedules.exe` | `ApplySharedSchedules.exe` |
| **내부 이름 (Internal name)** | `ApplySharedSchedules` | `ApplySharedSchedules` |
| **회사 (Company)** | `(주)청운정보시스템 (cisnet.co.kr)` | `Cheongun Information System (cisnet.co.kr)` |
| **설명 / 주석 (Comments)** | `마스터 전원 관리 스케줄 규칙을 내장하여 다른 PC에 원클릭으로 주입하고 자동 동기화하는 도구입니다.` | `One-click portable utility with embedded schedule rules to automatically configure remote/offline computers.` |

---

## 🛡️ 7. 포터블(무설치) 환경을 위한 원클릭 방화벽 등록 도구 (`Register_Firewall_Rules.bat`)

인스톨러를 거치지 않고 압축 파일(.zip)을 해제하여 사용하는 포터블 환경이거나, 회사/학교 등 엄격한 네트워크 보안 정책 환경에서 방화벽 예외를 사전에 수동 승인하고자 할 때 사용하는 스크립트입니다.

### 📌 동작 방식
1. **관리자 권한(Elevation) 자동 요청**: 일반 사용자로 실행 시 자동으로 UAC 관리자 권한 확인 창을 호출합니다.
2. **2종 프로그램 및 전용 포트 일괄 등록**:
   * `PowerController.exe`: Inbound & Outbound 규칙 (`profile=any`)
   * `PowerNetworkScheduler.exe`: Inbound & Outbound 규칙 (`profile=any`)
   * `TCP 9988`: 원격 스케줄 제어 및 상태 질의 수신 포트
   * `TCP 9989`: 상시 양방향 실시간 세션 허브 포트 (타이머/규칙 실시간 동기화 · 대기 큐 전달)
   * `TCP 9990`: 전용 P-256 ECDH + 4자리 SAS 페어링 수신 포트 (`PowerNetworkScheduler`)
   * `UDP 9985`: 방화벽 우회 역방향 채널 포트
   * `UDP 9986`: 로컬 LAN 자동 탐색 및 생존 비콘 브로드캐스트 포트
3. **사용 방법**:
   * 프로그램 폴더에 위치한 `Register_Firewall_Rules.bat` 파일을 마우스 우클릭 후 **[관리자 권한으로 실행]**을 선택합니다.
   * 1~2초 이내에 모든 규칙이 자동으로 등록되며, 이후 메인 및 커맨더 앱을 실행할 때 "공용 네트워크 액세스 허용" 보안 팝업이 일절 발생하지 않습니다.

---

## 💻 8. PC (Windows) 패키지 빌더 및 GitHub Actions CI/CD 자동 배포 (`scripts/build_packages.py`)

### 1) PC (Windows) 공식 패키징 파이프라인
프로젝트에 내장된 패키저(`python scripts/build_packages.py`)를 통해 PC (Windows) 배포 파일을 신속하고 안전하게 생성합니다:

| 대상 플랫폼 | 산출물 경로 | 용량 | 패키지 구성 및 설치 방식 |
| :--- | :--- | :--- | :--- |
| 💻 **PC (Windows)** | `release_assets/PowerController_Setup_v3.0.1.exe`<br>`release_assets/PowerNetworkScheduler_Setup_v3.0.1.exe` | 공식 인스톨러 2종 | Inno Setup 6 이중 설치 마법사(`.iss`), C++20 Win32+WebView2 상용 바이너리, **12대 순수 창작 C/C++ 네이티브 DLL**, 웹 대시보드/로고 산출물(`dist/`), 방화벽 등록 스크립트 |

* 모바일(스마트폰/태블릿)에서는 웹 브라우저 접속을 통해 실시간 반응형 원격 리모컨(PWA)으로 침대나 외부에서 PC 전원을 원격으로 제어할 수 있습니다.

### 2) 배포 파일 크기 무손실 최적화 (Size Dieting)
* **Inno Setup**: `Compression=lzma2/ultra64`, `SolidCompression=yes`를 적용하여 원본 바이너리를 30~40% 추가 압축.
* **ZIP 패키저**: Python zlib 최고 압축률인 `compresslevel=9`를 적용하여 전송 용량 최소화.
* **Vite Web Bundle**: `manualChunks`를 통해 청크 분할 및 프로덕션 소스맵 배제.

### 3) GitHub Actions CI/CD 자동 릴리스 워크플로 (Node.js 22 LTS)
* **`.github/workflows/release.yml`**:
  * GitHub의 최신 정책에 따라 **Node.js 22 LTS** 및 **Microsoft.Web.WebView2 NuGet SDK** 환경에서 자동 빌드 수행.
  * `git tag -a v3.0.1` 푸시 시 Windows Runner에서 자동 빌드 후 [GitHub Releases](https://github.com/AhBiYout-all/PowerController/releases)에 2종 공식 설치 파일 등록.

### 4) GitHub 원클릭 자동 동기화 및 릴리스 도구
* **`push_to_github.ps1`** (Windows PowerShell 원클릭 실행 - 원격 히스토리 `--force` 자동 동기화 및 태그 갱신 내장 ⭐)
* **`github_sync.py`** (Python 기반 크로스플랫폼 동기화 엔진)
* **`push_to_github.sh`** (macOS / Linux 전용)
* 실행 시 `package.json`의 버전(`v3.0.1`)을 자동으로 파싱하여 Git 태그(`v3.0.1`) 생성 및 GitHub Releases로 즉시 자동 전송됩니다.




