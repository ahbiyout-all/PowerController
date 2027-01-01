# PowerController 데스크톱 앱 문제 해결 및 빌드 가이드 (Desktop App Troubleshooting & Build Guide)

본 문서는 C++20 Win32+WebView2 하이브리드 애플리케이션(`PowerController.exe` 및 `PowerNetworkScheduler.exe`)에서 **"수정된 내용이 데스크톱 앱에 적용되지 않는 현상"**, **"Program Files UAC 권한 및 WebView2 초기화 실패"**, 그리고 최신 소스를 빌드·배포하는 절차를 안내합니다.

---

## 🔍 1. 주요 원인 및 증상 분석

### 🔴 원인 1: 소스 코드 수정 후 C++20 / React WebView2 UI 번들 재빌드 미실행
* **상황**:
  * React 프론트엔드(`src/*`) 또는 C++20 호스트(`/cpp/*`) 수정 후 `npm run build` 및 `build_cpp.bat`(CMake)을 실행하지 않으면, 설치본이 이전 `dist/` 및 `.exe` 바이너리를 계속 로드합니다.

---

### 🔴 원인 2: Windows UAC(사용자 계정 컨트롤) 권한 차단으로 인한 설정·WebView2 캐시 실패
* **상황**:
  * `C:\Program Files\PowerController\` 경로에서는 일반 사용자 권한으로 `.lic` 라이선스, `power_scheduler_rules.json`, `fleet_roster_v3.json` 및 WebView2 `userDataFolder`(`EBWebView`)를 생성할 수 없어 `E_ACCESSDENIED` (`0x80070005`)가 발생할 수 있습니다.
* **증상**:
  * WebView2 화면이 흰 화면/대체 폴백 창으로 표시되거나, 라이선스·스케줄·로스터가 앱 재실행 시 초기화됨.

---

### 🔴 원인 3: Windows 보안 '공용 네트워크에서 이 앱에 액세스하도록 허용하시겠습니까?' 팝업 및 [허용] 버튼 비활성화 (v2.8.1 해결)
* **상황**:
  * 원격 예약 제어 및 상시 세션/페어링 기능(포트 TCP `9988`/`9989`/`9990`, UDP `9985`/`9986` 수신 리스너)이 구동될 때, Windows Defender 방화벽이 외부 소켓 바인딩을 감지하고 보안 팝업을 호출합니다.
  * 특히 **회사/학교/도메인 관리 환경(Active Directory, GPO, Intune)**이나 공용 Wi-Fi로 설정된 PC의 경우, **"⚠️ 이 설정은 조직에서 관리합니다"**라는 경고와 함께 하단의 **[허용] 버튼이 회색으로 비활성화**되어 일반 사용자가 팝업을 통과하거나 닫을 수 없는 현상이 발생합니다.
* **증상**:
  * 프로그램 실행 시마다 방화벽 경고 팝업이 뜨고 [허용]을 누를 수 없어 [취소]를 누르면 원격 기능이 차단됨.

---

### 🔴 원인 4: 설치 완료 후 `CreateProcess 실패; 코드 2. 지정된 파일을 찾을 수 없습니다.` (`PowerController.exe` 누락) (v3.0.1 해결)
* **상황**:
  * Visual Studio MSVC 컴파일 시 `<windows.h>`의 `min`/`max` 매크로가 C++20 `std::max`/`std::min`과 충돌하여 바이너리 빌드가 중단되거나, Inno Setup(`PowerController.iss`)에 `skipifsourcedoesntexist`가 지정되어 C++ 실행 파일이 빠져 있어도 설치 프로그램이 오류 없이 생성되던 문제가 있었습니다.
* **영구 해결 조치**:
  * `cpp/CMakeLists.txt` 및 모든 Windows C++ 소스에 `NOMINMAX` · `WIN32_LEAN_AND_MEAN` 전처리기 정의 및 한글 경로 UTF-8 안전 변환(`MultiByteToWideChar`)을 적용했습니다.
  * `PowerController.iss`에서 핵심 실행 파일(`PowerController.exe`, `PowerNetworkScheduler.exe`, `dist/index.html`, `dist/assets/*`)의 `skipifsourcedoesntexist` 플래그를 제거하고, `scripts/build_packages.py`와 GitHub Actions(`release.yml`)가 컴파일·스테이징·인스톨러 산출물을 0바이트/누락 없이 강제 검증하도록 보완했습니다.

---

### 🔴 원인 5: 대상 PC에서 `VCRUNTIME140.dll` / `MSVCP140.dll` 누락으로 앱이 실행되지 않는 현상 (v3.0.1 해결)
* **상황**:
  * Visual C++ 재배포 가능 패키지(VC++ Redistributable)가 설치되지 않은 클린 Windows PC에서 동적 링크(`/MD`)된 C++ 바이너리나 **9대 핵심 네이티브 DLL**을 실행하면 시스템 오류 팝업과 함께 실행이 즉시 실패합니다.
* **영구 해결 조치**:
  * `cpp/CMakeLists.txt`에서 `MSVC_RUNTIME_LIBRARY`를 `MultiThreaded`(`/MT`) 정적 링크로 고정하고, `scripts/build_packages.py`의 9대 핵심 네이티브 DLL 빌드(`compile_native_dlls`)와 MinGW 폴백에도 `/MT` 및 `-static -static-libgcc -static-libstdc++` 정적 링크를 일괄 적용해 외부 런타임 없이 단독 실행되도록 개선했습니다.

---

## 🛠️ 2. 아키텍처 개선 및 영구 해결 방안 (v3.0.1+ / v3.6.3 적용 완료)

### ✅ 해결책 A: `%LOCALAPPDATA%\PowerController\` 안전 저장소 격리 (`writableDataPath` & `executableDirectory`)
PowerController v3.6.3 (`Win32WebView2Host`)은 실행 디렉터리와 쓰기 데이터 경로를 엄격히 분리했습니다:

1. **사용자 데이터 & WebView2 캐시 격리 (`writableDataPath`)**:
   * `WebView2Cache`, `powercontroller_v3.lic`, `scheduler_v3.lic`, `site_secret.dat`, `pairing_state_v3.json`, `pending_queue_v3.json`, `power_scheduler_rules.json`, `fleet_roster_v3.json`을 **`%LOCALAPPDATA%\PowerController\`** 경로에 자동 생성/저장하며, 동일 PC 자동 연동 시 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat`를 공유합니다. (포터블 실행이 필요할 경우 실행 폴더에 `portable.flag` 배치 시 로컬 경로 우선 사용)
2. **시작 프로그램 CWD 독립 탐색 (`executableDirectory`)**:
   * Windows 시작 프로그램이나 바로가기로 실행되어 작업 디렉터리(CWD)가 `C:\Windows\System32` 등으로 바뀌어도 `GetModuleFileNameW` 기반 실행 파일 폴더에서 `dist\index.html` 및 **9대 핵심 순수 창작 DLL**을 정확히 로드합니다.
3. **WebView2 미설치 환경 자동 폴백 (`WM_WEBVIEW2_FALLBACK`)**:
   * Microsoft Edge WebView2 런타임이 없는 PC에서도 백그라운드 TCP `9988`/`9989`/`9990` · UDP `9985`/`9986` 엔진이 정상 기동되며 Win32 상태 안내 창으로 대체 표출됩니다.

---

### ✅ 해결책 B: 소스 코드 수정 후 C++20 & WebView2 재빌드 (`build_cpp.bat` → `build_packages.py --cpp-only`)
```cmd
npm run build
build_cpp.bat
python scripts/build_packages.py
```
1. `dist\index.html`, `dist\PowerController.png`, `dist\manifest.json` WebView2 UI 자산 최신화 (`npm run build`)
2. CMake + Visual Studio/MinGW 기반 `PowerController.exe`, `PowerNetworkScheduler.exe`, `cpp_v3_test.exe` 컴파일 및 단위 테스트 검증 (`build_packages.py`는 `--allow-stubs` 미지정 시 실제 Windows 바이너리/Inno Setup 빌드 성공을 강제 검증)
3. Inno Setup 6 최종 설치 파일 **`PowerController_Setup_v3.6.3.exe`** 및 **`PowerNetworkScheduler_Setup_v3.6.3.exe`** 생성 (`build_packages.py`가 `public/` 로고·매니페스트를 양측 `dist/`로 자동 복사)

---

### ✅ 해결책 C: Windows Defender 방화벽 3중 사전 무음 등록 체계 (v2.8.1 적용 완료)
공용 네트워크 보안 경고 및 조직 관리 차단 팝업을 원천 차단하기 위해 3단계 방화벽 사전 등록 체계가 구축되었습니다:

1. **설치 단계 사전 등록 (`PowerController.iss`)**:
   * 인스톨러 실행 시 이미 획득한 관리자 권한(`PrivilegesRequired=admin`)을 통해 **메인(`PowerController.exe`) 및 커맨더(`PowerNetworkScheduler.exe`)** 둘 다 모든 프로필(도메인/개인/공용, `profile=any`)에 대해 인바운드/아웃바운드 허용 규칙을 사전 주입합니다.
   * 이에 따라 설치 후 첫 실행 시에도 Windows는 이미 등록된 규칙으로 인식하여 UAC 보안 팝업을 일절 띄우지 않습니다.
2. **프로그램 내부 무음 자동 점검 (`NativeHardwareSuite::ensureFirewallPorts`)**:
   * 메인 앱과 커맨더 앱 기동 시 `FirewallNative.dll`(`NativeBatchRegisterSuite` / `NativeAddPortRule`) COM 인터페이스로 TCP `9988`/`9989`/`9990` 및 UDP `9985`/`9986` 방화벽 규칙을 0.05초 내 무음 등록합니다.
3. **독립형 원클릭 배치 스크립트 (`Register_Firewall_Rules.bat`)**:
   * 포터블 사용자나 사내 IT 관리자는 프로그램 폴더의 `Register_Firewall_Rules.bat` 파일을 우클릭 후 **[관리자 권한으로 실행]**하면 즉시 모든 규칙이 등록됩니다.

### ✅ 해결책 D: 원격 무인 설치 시 프로세스 강제 종료 및 파일 락 우회 (`v2.9.1` 적용 완료)
원격 관리 도구(GPO, Intune, PsExec)를 통해 무인 설치 진행 시 기존 백그라운드 프로세스가 파일 핸들을 점유하고 있어 설치가 멈추거나 실패하는 문제를 원천 차단했습니다:

1. **다계층 강제 종료 파이프라인**:
   - 로컬 소켓 리스너(포트 59384)에 `QUIT` 신호 선제 발송.
   - `taskkill /F /T /IM PowerController.exe`, PowerShell `Stop-Process -Force`, WMIC 프로세스 강제 종료 3중 트리거 실행.
2. **파일 락 자동 우회 (`.old_XXXX` 리네이밍)**:
   - 파일 잠금(`ERROR_SHARING_VIOLATION`) 발생 시 기존 실행 파일의 이름을 임시 파일(`.old_XXXX`)로 즉시 변경하여 락을 우회하고 새 바이너리를 중단 없이 100% 주입.

---

## 📋 3. v3.6.3 Commercial 정상 반영 확인 체크리스트

빌드 완료 후 `PowerController.exe` 및 `PowerNetworkScheduler.exe`를 실행하여 다음 사항을 확인하십시오:

- [ ] **버전 및 프로토콜**: 하단 상태바 및 `get_host_info`가 `v3.6.3` / `proto_ver: "3.0"` / `native_dll_count: 9`로 표시되는지 확인.
- [ ] **헤더 로고 자산 및 베이지 초기 UI (`PowerController.exe`)**: 상단 인라인 `<PowerControllerLogo />`가 선명히 렌더링되고, 최초 시작 시 `beige` 테마·`860×630` 표준 4탭 유틸리티 화면(이모지 미노출, 설정 탭 내 간단한 연결 승인/해제만 표시)으로 동작하는지 확인.
- [ ] **Program Files UAC 격리 저장**: 일반 사용자 권한 실행 시 `%LOCALAPPDATA%\PowerController\` 및 `%LOCALAPPDATA%\PowerNetworkScheduler\` 하위에 `WebView2Cache`, `.lic`, `site_secret.dat`, `pending_queue_v3.json`이 생성되고 재실행 후 유지되는지 확인.
- [ ] **동일 PC 자동 연동 · LAN SAS 페어링 · TCP `9989` 상시 세션 (`PowerNetworkScheduler.exe`)**: 동일 PC 자동 연동(`same_pc_linked`) 및 원격 **[LAN 자동 탐지]** → 4자리 SAS 승인 페어링 → 오프라인 대기 큐 자동 전달 · 클라이언트 규칙 조회/동기화 · 타이머 일시정지/재개/취소가 동작하는지 확인.
- [ ] **50대 네트워크 관제 2단 분할 및 실통신 (`PowerNetworkScheduler.exe`)**: 좌측 50대 좌석맵/목록 + 우측 고정 제어 패널에서 실제 호스트 폴링·배치·WOL(`isAllowedLanIpv4` 검증 포함) 및 `POWERCONTROLLER_MASTER_KEY` 조건부 확인 키 UI가 동작하는지 확인.
- [ ] **브라우저/OS 언어 자동 감지 및 4대 테마 고대비**: `beige`/`white`/`gray`/`dark` 4종 테마 전환과 `KO`/`EN` 전환 시 텍스트 가독성과 대비가 유지되는지 확인.
- [ ] **컴팩트 위젯(2종) · OS 데스크탑 상단 알람 시계 연동**: `standard` · `minimal_bar` 위젯 설정과 `PowerController.exe` 상단 `HWND_TOPMOST` 알람 시계 오버레이(`sync_timer_state` 즉시 카운트다운/일시정지 반영)가 정상 동작하는지 확인.
- [ ] **Win32 시스템 트레이 및 백그라운드 카운트다운**: 양측 앱의 트레이 아이콘·다국어 우클릭 메뉴(클라이언트 빠른 예약·일시정지·취소·즉시 전원 / 관제 타워 온라인 상태), 헤더 `트레이` 버튼 은닉, 풍선 알림, 트레이 상태에서 타이머 종료 정시 집행 및 `VCRUNTIME140.dll` 없는 클린 PC 단독 기동 여부를 확인.
