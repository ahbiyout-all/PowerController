# PowerController 강제 종료 플래그 (/f) 기술 및 운영 가이드 (Force Close Guide)

본 문서는 **PowerController v2.6.0+** 및 **v3.0.0 Commercial (C++20 Win32 + WebView2)**에 걸쳐 적용되는 **실행 중인 프로그램 강제 종료 플래그(`force_close` / Windows `/f` 파라미터)**의 설계 배경, 기술적 동작 원리, 기본 활성화(Default: Enabled) 정책 및 안전 수칙을 기술합니다.

---

## 📌 1. 개요 및 설계 배경 (Overview & Background)

Windows 운영체제에서 `shutdown.exe` 명령어를 호출할 때 기본 동작 방식은 다음과 같습니다:
* 실행 중인 모든 프로세스에 종료(WM_CLOSE / WM_QUERYENDSESSION) 신호를 보냅니다.
* 이때 메모장, 워드, 브라우저 등의 프로그램에 저장되지 않은 문서가 있거나, 특정 백그라운드 프로세스가 응답하지 않으면 윈도우는 **"저장하시겠습니까?"** 또는 **"이 앱이 시스템 종료를 방해하고 있습니다"** 대화상자를 띄우며 종료 카운트다운을 대기하거나 취소합니다.
* 사용자가 컴퓨터 앞을 지키고 있지 않은 상황(퇴근 후 자동 종료, 야간 취침 전 타이머, 원격 관리자 스케줄링 등)에서는 이로 인해 **컴퓨터가 밤새 켜져 있거나 전원 관리가 실패하는 심각한 문제**가 빈번히 발생합니다.

이를 원천 해결하기 위해 시스템 종료 및 재시작 시 **Windows `/f` (Force) 파라미터**를 결합하는 메커니즘을 전면 도입했습니다.

---

## ⚡ 2. 기본 활성화(Default: Enabled) 정책 수립 근거

PowerController는 **"설정된 시간 또는 예약된 시각에 전원 차단을 100% 확실하게 집행한다"**는 신뢰성 최우선 원칙에 따라 다음과 같이 기본값을 책정하였습니다:

1. **기본값**: `True (활성화 상태 / Enabled)`
2. **효과**: 사용자가 프로그램을 처음 설치하거나 별도의 추가 설정을 건드리지 않아도, 지정된 시간이 만료되면 방해 프로그램에 구애받지 않고 안전하고 확실하게 전원 제어가 완료됩니다.
3. **자유로운 제어**: 중요한 미저장 작업을 수동으로 보호하고자 하는 사용자는 메인 화면 또는 환경설정에서 원클릭으로 손쉽게 비활성화(`False`)할 수 있습니다.

---

## 🛠 3. 기술 구현 아키텍처 (Technical Implementation)

### 3.0 C++20 네이티브 코어 & `PowerExecNative.dll` (`power_controller_main.cpp`, v3.0.0 기본 경로)

* **설정 영속화 (`agent_prefs.json`)**: `state.prefs.force_close`의 기본값은 `true`이며, `save_agent_prefs` JSON-RPC 및 원격 `sync_device_rules` 동기화 시에도 `force_close` 속성이 함께 저장·전파됩니다.
* **서브프로세스 없는 OS 전원 집행 (`PowerExecNative.dll`)**: 종료/재시작 카운트다운 만료 시 `DiskFlushNative::NativePreShutdownSync()`로 NTFS/레지스트리 버퍼를 플러시한 뒤 `NativeExecuteSystemShutdown(reboot, force=state.prefs.force_close, 2, ...)`을 직접 호출하며, `Shutdown` 실행 파일 스폰 없이 즉시 안전하게 강제 종료합니다.

---

### 3.1 Python 보조 폴백 엔진 (`main.py`)

#### A. 상태 선언 및 영구 보존
```python
# main.py __init__
self.force_close_enabled = tk.BooleanVar(value=True)  # 기본 활성화 (Default: Enabled)

# load_settings()
self.force_close_enabled.set(settings.get("force_close_enabled", True))

# save_settings()
settings["force_close_enabled"] = bool(self.force_close_enabled.get())
```

#### B. 시스템 명령 실행 분기
```python
# execute_power_action(mode, force_flag)
force = force_flag if force_flag is not None else self.force_close_enabled.get()
force_param = " /f" if force else ""

if mode in ["shutdown", "종료"]:
    cmd = f"shutdown /s{force_param} /t 2"
elif mode in ["restart", "재부팅", "다시 시작"]:
    cmd = f"shutdown /r{force_param} /t 2"
```

---

### 3.2 React 웹 · WebView2 UI (`DesktopAppView.tsx`, `App.tsx`, `PowerSimulator.tsx`)

#### A. 영속화 및 C++20 호스트 동기화
* WebView2 호스트 실행 시 `save_agent_prefs` / `sync_timer_state` JSON-RPC를 통해 `force_close` 상태가 C++ 백엔드로 즉시 동기화되며, 웹 단독 실행 시에는 `localStorage` 키 `power_force_close_enabled`(기본값 `true`)에 보존됩니다.

#### B. UI 접근성
1. **타이머 & 간편 제어 옵션**:
   * `PowerController` 간편 제어·환경 설정 화면에서 **`실행 중인 앱 강제 종료 (/f)`** 옵션을 손쉽게 켜고 끌 수 있습니다.
2. **환경설정 모달 & 관제 규칙 동기화**:
   * 웹 환경설정 트랜잭션(`Confirm / Cancel`) 및 `PowerNetworkScheduler`의 원격 스케줄 규칙 동기화(`/api/fleet/rules/sync`, `sync_device_rules`) 시에도 `force_close` 옵션이 일관되게 반영됩니다.
3. **가상 전원 시뮬레이터 (`PowerSimulator.tsx`)**:
   * 강제 종료 옵션이 활성화된 상태에서 시뮬레이션 가동 시 `/f` 플래그 적용 상태가 직관적으로 표시됩니다.

---

## 🔒 4. 보안 및 안전 사용 수칙 (Safety & Precautions)

* **정기적 저장 습관**: `/f` 플래그가 활성화되어 있으면 저장되지 않은 문서 편집 창이 있더라도 즉시 닫힙니다. 퇴근 전이나 장시간 자리 비움 전에는 반드시 작성 중인 중요 문서나 작업물을 저장해 두는 것을 권장합니다.
* **임시 해제**: 만약 특정 날짜에 중요한 렌더링이나 긴급 데이터 저장을 수동으로 확인한 후 종료하고 싶다면, 메인 화면의 `⚡ 강제 닫기 (/f)` 체크를 잠시 해제하십시오.
* **네트워크 원격 전송 시**: 원격 관리자가 다른 PC에 스케줄을 배포할 때도 `force_close: true` 속성이 기본 동봉되어 원격 컴퓨터의 안정적인 종료를 보장합니다.

---

## 🌐 5. 관련 공식 링크
* **공식 블로그**: [https://ahbiyoutvibe.blogspot.com/](https://ahbiyoutvibe.blogspot.com/)
* **소속사**: (주)청운정보시스템 ([https://www.cisnet.co.kr](https://www.cisnet.co.kr)) | **개발자**: AhBiYout
