# PowerController 9대 핵심 순수 창작 DLL 명세서 (DLL C ABI Specification)

**버전**: v3.6.3  
**갱신 일자**: 2027-01-01  

---

## 📌 문서 개요
본 문서는 PowerController Commercial Suite (`PowerController.exe`, `PowerNetworkScheduler.exe`)의 저수준 Windows OS 제어, 암호화, 방화벽 COM 제어, 50~500대 LAN 관제 및 직접 전원 실행을 담당하는 **9대 핵심 순수 창작 네이티브 DLL**의 C ABI 익스포트 함수, 파라미터 규격, 반환값, C++20 `NativeHardwareSuite` 바인딩 인터페이스를 정의합니다.  
*(참고: 기존 `DiskFlushNative.dll`, `AudioDimmerNative.dll`, `DisplayDdcNative.dll` 및 레거시 `native_bridge.py`는 실효성 감사에 따라 `v3.5.0`에서 제거되었으며, `preShutdownSync()`는 `RegFlushKey(HKEY_CURRENT_USER)` 안전 폴백을 내장 유지합니다.)*

---

## 📜 C ABI 함수 명세 (9대 핵심 Pure Custom DLLs)

### [A] `PowerCoreNative.dll` (`native/power_core_native.cpp`)
하드웨어 RTC 웨이크업, 절전 방지 및 무음 프로세스 트리 제어 엔진

* `BOOL NativeIsHardwareWakeSupported(void)`: ACPI 웨이크업 타이머 생성 가능 여부 반환 (`TRUE`/`FALSE`).
* `BOOL NativeSetHardwareWakeTimer(double seconds)`: `CreateWaitableTimerW` + `SetWaitableTimer(..., fResume=TRUE)`로 절전(S3) 중에도 PC를 깨우는 하드웨어 타이머 등록 (`seconds` 최대 10년 클램핑).
* `BOOL NativeCancelHardwareWakeTimer(void)`: 활성화된 하드웨어 웨이크업 타이머 취소 및 핸들 해제.
* `BOOL NativeSetSleepPrevention(int prevent_sleep, int keep_display)`: `SetThreadExecutionState` 기반 시스템/화면 절전 진입 차단 및 복구.
* `int NativeKillProcessTree(unsigned long root_pid)`: `CreateToolhelp32Snapshot` 단일 스냅샷 + 동적 확장(`realloc` 최대 16,384노드) + 사이클 가드 기반 하위 프로세스 트리 무음 강제 종료.
* `int NativeKillProcessByName(const wchar_t* process_name)`: 실행 파일명 일치 프로세스 일괄 무음 종료(자기 자신 PID 보호).

---

### [B] `NetBeaconEngine.dll` (`native/net_beacon_engine.cpp`)
Winsock2 비동기 UDP 비콘(Port 9985/9986) 리스너 및 512슬롯 FIFO 링버퍼 엔진

* `BOOL NativeStartBeaconListener(int port)`: 지정 포트(`1..65535`)로 백그라운드 UDP 리스너 스레드 가동 (`g_hBindEvent` 동기화 바인딩 검증).
* `BOOL NativeStopBeaconListener(void)`: 리스너 스레드 종료 및 소켓 자원 회수.
* `int NativeGetBeaconQueueCount(void)`: 512슬롯 링버퍼 내 대기 중인 패킷 수 반환.
* `int NativeGetNextBeaconPacket(char* out_ip, int max_ip_len, int* out_port, char* out_data, int max_data_len)`: 가장 오래된 수신 비콘 패킷 1건을 원자적으로 인출(성공 `1`, 큐 비어있음 `0`).
* `BOOL NativeSendBroadcast(int port, const char* data, int data_len)`: LAN 브로드캐스트(`255.255.255.255`) 및 로컬 루프백(`127.0.0.1`) 동시 UDP 송출.
* `BOOL NativeSendDirect(const char* ip, int port, const char* data, int data_len)`: `inet_pton` 검증된 대상 IP로 유니캐스트 UDP 패킷 송출.

---

### [C] `FirewallNative.dll` (`native/firewall_native.cpp`)
Windows Defender Firewall `INetFwPolicy2` / `INetFwRules` COM 직결 제어기 (per-call `ScopedComInit` RAII)

* `int NativeBatchRegisterSuite(const wchar_t* target_dir, const wchar_t* version_str)`: `PowerController.exe`, `PowerNetworkScheduler.exe` 인/아웃바운드 및 TCP 9988·9989, UDP 9985·9986, 버전 표기 규칙을 0.05초 내 일괄 등록(등록 규칙 수 반환, 실패 시 `-1`).
* `int NativeBatchRemoveSuite(const wchar_t* version_str)`: 등록된 PowerController Suite 방화벽 규칙 일괄 삭제.
* `BOOL NativeAddApplicationRule(const wchar_t* rule_name, const wchar_t* exe_path, int direction)`: 단일 실행 파일 허용 규칙 추가 (`direction`: `1`=Inbound, `2`=Outbound).
* `BOOL NativeAddPortRule(const wchar_t* rule_name, int protocol, const wchar_t* port_str, int direction)`: 단일 포트 허용 규칙 추가 (`protocol`: `6`=TCP, `17`=UDP).
* `BOOL NativeDeleteRule(const wchar_t* rule_name)`: 명칭 기반 방화벽 규칙 삭제.
* `BOOL NativeIsFirewallRulePresent(const wchar_t* rule_name)`: 규칙 등록 여부 즉시 확인.

---

### [D] `SysPowerHook.dll` (`native/sys_power_hook.cpp`)
Windows 세션 변경 알림 훅, 하드웨어 배터리 감시 및 비차단 전원 액션 트리거

* `BOOL NativeStartSessionHook(void)`: `HWND_MESSAGE` + `WTSRegisterSessionNotification` 백그라운드 세션 감시 스레드 시작.
* `BOOL NativeStopSessionHook(void)`: 세션 훅 해제 및 스레드 안전 종료.
* `int NativeGetLastSessionEvent(void)`: 마지막 수신 세션 이벤트 코드 (`7`: `WTS_SESSION_LOCK`, `8`: `WTS_SESSION_UNLOCK`).
* `int NativeGetNextSessionEvent(int* out_event_type, int* out_session_id)`: 64슬롯 큐에서 세션 이벤트 인출 (`1`/`0`).
* `BOOL NativeIsSessionLocked(void)`: 현재 사용자 세션 잠금 상태 여부.
* `BOOL NativeGetBatteryStatus(int* out_ac_status, int* out_battery_flag, int* out_percent, int* out_life_time)`: `GetSystemPowerStatus` 실시간 조회.
* `BOOL NativeIsOnBatteryPower(void)` / `int NativeGetBatteryPercent(void)` / `BOOL NativeIsBatteryCritical(int threshold_percent)`: 배터리 상태/잔량/위험 임계치 판정.
* `BOOL NativeLockWorkStation(void)`: `LockWorkStation()` 네이티브 즉시 호출.
* `BOOL NativeTurnOffMonitor(void)`: `SendMessageTimeoutW(HWND_BROADCAST, WM_SYSCOMMAND, SC_MONITORPOWER, 2, SMTO_ABORTIFHUNG | SMTO_BLOCK, 500, ...)` 비차단 모니터 절전 전환.

---

### [E] `ScheduleCrypto.dll` (`native/schedule_crypto.cpp`)
외부 의존성 없는 순수 C99 SHA-256, HMAC-SHA256, CSPRNG 암호화 봉투 엔진

* `BOOL NativeComputeSHA256(const unsigned char* data, int data_len, char* out_hex, int max_hex_len)`: SHA-256 64자리 16진수 계산.
* `BOOL NativeGenerateHMAC(const char* data, const char* key, char* out_hmac_hex, int max_len)`: HMAC-SHA256 전자 서명 생성.
* `BOOL NativeVerifyScheduleSignature(const char* json_data, const char* signature_hex, const char* master_key)`: `constant_time_compare()` 기반 타이밍 공격 방어 서명 검증.
* `int NativeEncryptSchedule(const char* plaintext, const char* master_key, char* out_b64, int max_out_len)`: `RtlGenRandom` CSPRNG 16바이트 Salt + 32바이트 HMAC + XOR-Sponge 암호문을 Base64 봉투로 출력(바이트 길이 반환, 오류 시 음수).
* `int NativeDecryptSchedule(const char* in_b64, const char* master_key, char* out_plaintext, int max_out_len)`: Base64 디코드 및 상수 시간 HMAC 무결성 검증 후 평문 복원(위변조 시 `-2` 반환).

---

### *(아카이브 / v3.5.0 제거)* [F] `DiskFlushNative.dll`
- 실효성·권한 감사(`v3.5.0`)에 따라 독립 DLL 빌드 대상에서 제거되었습니다. `NativeHardwareSuite::preShutdownSync()`는 Win32 `RegFlushKey(HKEY_CURRENT_USER)`를 직접 호출하여 비관리자 환경에서도 사용자 설정을 안전하게 플러시합니다.

---

### *(아카이브 / v3.5.0 제거)* [G] `AudioDimmerNative.dll`
- Web Audio API 및 OS 볼륨 관리 정책 단순화(`v3.5.0`)에 따라 제거되었습니다.

---

### *(아카이브 / v3.5.0 제거)* [H] `DisplayDdcNative.dll`
- 물리 모니터 DDC/CI 벤더별 호환성 편차로 인해 `v3.5.0`에서 제거되었으며, 관련 RPC/스텁(`set_display_brightness`)도 `v3.6.0`에서 완전 제거되었습니다.

---

### [I] `LowLevelInputIdleNative.dll` (`native/low_level_input_idle_native.cpp`)
Win32 `GetLastInputInfo` 기반 32비트 롤오버 안전 유휴 시간 측정기

* `DWORD NativeGetSystemIdleMilliseconds(void)`: `(DWORD)(GetTickCount() - lii.dwTime)` 모듈로 감산으로 49.7일 오버플로우 오차 없는 유휴 밀리초 반환.
* `double NativeGetSystemIdleSeconds(void)`: 경과 유휴 시간(초) 반환.
* `BOOL NativeIsSystemIdleFor(double target_seconds)`: 지정 유휴 기준 초과 여부 판별.

---

### [J] `CommanderTcpDispatcherNative.dll` (`native/commander_tcp_dispatcher.cpp`)
커맨더 전용 논블로킹 Winsock2 TCP/UDP 페이로드 및 ACK 송수신 엔진

* `int NativeSendRuleCommandWithAck(const char* ip, int port, const char* payload, int payload_len, int timeout_ms, char* out_ack_buf, int max_ack_len)`: `FIONBIO` + `select()` 정밀 타임아웃으로 TCP 연결/전송 및 JSON ACK 수신(수신 바이트 수 `>= 0`, 오류/타임아웃 `-1`).
* `BOOL NativeSendSingleRuleCommand(const char* ip, int port, const char* payload, int payload_len)`: 기본 `1500ms` 타임아웃 단일 대상 송신.
* `BOOL NativeBroadcastCommandFast(int port, const char* payload, int payload_len)`: LAN UDP 브로드캐스트 초고속 송출.

---

### [K] `CommanderPingScannerNative.dll` (`native/commander_ping_scanner.cpp`)
커맨더 전용 32스레드 병렬 ICMP Echo + `SendARP` 스캐너 및 Wake-on-LAN 송출기

* `BOOL NativePingSingleTarget(const char* ip_str, DWORD timeout_ms, DWORD* out_rtt_ms)`: `IcmpSendEcho` 단일 IP 생존 및 RTT(ms) 측정.
* `BOOL NativeSendArpProbe(const char* ip_str, char* out_mac_str, int max_mac_len)`: `SendARP`로 L2 MAC 주소(`XX:XX:XX:XX:XX:XX`) 즉시 조회.
* `int NativeBatchScanLanTargets(TargetPcStatus* entries, int count, DWORD timeout_ms)`: 최대 32개 Win32 워커 스레드로 `entries[]` 배열(`ip`, `is_online`, `round_trip_ms`, `mac_address`)을 병렬 스캔(온라인 호스트 수 반환).
* `BOOL NativeSendWakeOnLanEx(const char* mac_hex_str, const char* broadcast_ip, int port)`: 전역 브로드캐스트 + 지정 서브넷 브로드캐스트로 102바이트 WoL 매직 패킷 송출.
* `BOOL NativeSendWakeOnLan(const char* mac_hex_str, int port)`: 기본 WoL 매직 패킷 브로드캐스트 송출.

---

### [L] `PowerExecNative.dll` (`native/power_exec_native.cpp`) *(신규)*
Win32 토큰 특권(`SE_SHUTDOWN_NAME`) 획득 및 서브프로세스 없는 OS 전원 실행 엔진

* `BOOL NativeEnableShutdownPrivilege(void)`: `OpenProcessToken` + `AdjustTokenPrivileges(SE_SHUTDOWN_NAME)` + `GetLastError() == ERROR_SUCCESS` 엄격 검증.
* `BOOL NativeCheckPowerCapabilities(int* out_can_suspend, int* out_can_hibernate, int* out_has_shutdown_priv)`: ACPI S3/S4 지원 여부 및 종료 특권 보유 여부 조회.
* `BOOL NativeExecuteSystemShutdown(BOOL reboot, BOOL force, DWORD timeout_sec, const wchar_t* reason)`: `InitiateSystemShutdownExW` (실패 시 `ExitWindowsEx` 폴백) 기반 OS 종료/재시작.
* `BOOL NativeExecuteSuspendState(BOOL hibernate, BOOL force_critical)`: 정식 C ABI `SetSuspendState(hibernate, force_critical, FALSE)` 호출로 `rundll32` 스택 손상 없이 절전(S3)/최대 절전(S4) 진입(RTC 웨이크업 타이머 활성 유지).
* `BOOL NativeExecuteLogoff(BOOL force)`: `ExitWindowsEx(EWX_LOGOFF | ...)` 기반 로그아웃.
* `BOOL NativeAbortSystemShutdown(void)`: 진행 중인 `InitiateSystemShutdownExW` 카운트다운 즉시 취소.

---

## ⚙️ C++20 네이티브 스위트 (`NativeHardwareSuite`)

C++20 상용 코어(`cpp/include/pc_v3/win32_webview2_host.hpp`, `cpp/src/native_hardware_suite.cpp`)는 실행 디렉터리(`executableDirectory()`)에서 **9대 핵심 DLL**을 `LoadLibraryW` / `GetProcAddress`로 직접 동적 로드(`NativeHardwareSuite`)합니다. (특정 DLL이 없는 환경에서는 Win32 API 안전 폴백 경로로 투명 동작합니다.)

```cpp
#include "pc_v3/win32_webview2_host.hpp"

pc_v3::NativeHardwareSuite native_suite;
native_suite.loadFromDirectory(pc_v3::Win32WebView2Host::executableDirectory());

// 1. 로드된 핵심 순수 창작 DLL 개수 진단 (최대 9종)
int count = native_suite.loadedCount();

// 2. HKCU 레지스트리 플러시 후 서브프로세스 없는 네이티브 전원 제어 / 화면 잠금
native_suite.preShutdownSync();
native_suite.executeSystemShutdown(false, true, 2, L"PowerController Scheduled Shutdown");
native_suite.lockWorkStation();
```

---

## 🛠️ 9대 핵심 DLL 수동 컴파일 명령 (MinGW-w64)

```cmd
g++ -std=c++17 -O2 -shared -o PowerCoreNative.dll            native/power_core_native.cpp           -lkernel32 -luser32
g++ -std=c++17 -O2 -shared -o NetBeaconEngine.dll            native/net_beacon_engine.cpp           -lkernel32 -luser32 -lws2_32
g++ -std=c++17 -O2 -shared -o FirewallNative.dll             native/firewall_native.cpp             -lole32 -loleaut32
g++ -std=c++17 -O2 -shared -o SysPowerHook.dll               native/sys_power_hook.cpp              -lkernel32 -luser32 -lwtsapi32
g++ -std=c++17 -O2 -shared -o ScheduleCrypto.dll             native/schedule_crypto.cpp             -lkernel32 -ladvapi32
g++ -std=c++17 -O2 -shared -o LowLevelInputIdleNative.dll    native/low_level_input_idle_native.cpp -lkernel32 -luser32
g++ -std=c++17 -O2 -shared -o CommanderTcpDispatcherNative.dll native/commander_tcp_dispatcher.cpp  -lkernel32 -lws2_32
g++ -std=c++17 -O2 -shared -o CommanderPingScannerNative.dll native/commander_ping_scanner.cpp      -lkernel32 -lws2_32 -liphlpapi
g++ -std=c++17 -O2 -shared -o PowerExecNative.dll            native/power_exec_native.cpp           -lkernel32 -luser32 -ladvapi32 -lpowrprof
```
> 루트 `build_cpp.bat` (`scripts/build_packages.py --cpp-only` 래퍼) 또는 `python scripts/build_packages.py` 실행 시 9대 핵심 DLL 전체(`.cpp`, `extern "C"` ABI 유지)를 빌드·스테이징한 뒤 `PowerController.iss` 및 `PowerNetworkScheduler.iss` 인스톨러에 번들링합니다.
