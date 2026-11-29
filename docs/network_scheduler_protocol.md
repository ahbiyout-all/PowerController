# PowerController ↔ PowerNetworkScheduler 네트워크 연결 및 프로토콜 명세서 (AI-Ready Specification v2.9.2)

> **목적 (Purpose)**
> 본 문서는 **PowerController(수신 에이전트/디바이스 컨트롤러)**, **PowerNetworkScheduler(원격 관제 타워)**, 그리고 **웹/데스크톱 시뮬레이터 브리지(`HostControlBridge`)** 간의 모든 네트워크 통신 규약, 와이어 프레이밍(Wire Framing), 암호화 서명, 권한 매트릭스, 페이로드 JSON 스키마를 정의합니다.
> 외부 AI 코딩 에이전트 또는 개발자가 원본 소스코드를 열람하지 않고도 **100% 호환되는 클라이언트·컨트롤러·모니터링 앱을 즉시 구현**할 수 있도록 모든 상수, 포트, 타임아웃, 예외 규칙을 명시합니다.

---

## 1. 시스템 구성 요소 및 포트 매트릭스 (Topology & Ports)

| 컴포넌트 | 역할 (Role) | 바인딩/송신 포트 | 설명 |
| :--- | :--- | :--- | :--- |
| **Device Controller (`main.py`)** | 수신 서버 + 비콘 송신기 | **TCP `9988`** (Inbound Bind `0.0.0.0`)<br>**UDP `9985`** (Inbound Bind `""`, 실패 시 `0`)<br>**UDP `9986`** (Outbound Broadcast/Loopback) | 명령 실행(종료/재부팅/절전/잠금/알람/스케줄), 2초 주기 상태 비콘 송출, 방화벽 우회 역방향 명령 수신 |
| **Network Scheduler (`network_scheduler.py`)** | 관제 타워 (송신기 + 비콘 허브) | **TCP `9988`** (Outbound Connect)<br>**UDP `9986`** (Inbound Bind `""`)<br>**UDP `9985`** (Outbound Unicast/Broadcast)<br>**UDP `9`, `7`** (Outbound WOL) | 50대 병렬 명령 전송(최대 24워커), 비콘/비동기 ACK 수집, TCP 실패 시 UDP `9985` 우회 채널 자동 폴백, 순차 WOL |
| **Web / Desktop Bridge (`src/types.ts`)** | 로컬 UI 호스트 브리지 | 인메모리 브리지 (`HostControlBridge`) | 웹·데스크톱 앱에서 실제 호스트 설정(`networkReceiveEnabled`, `hostAuthToken`, `masterRecoveryKey`)과 시뮬레이터 상태 동기화 |

### 1.1 통신 채널 우선순위 및 시퀀스 다이어그램

```text
[Network Scheduler (Admin PC)]                      [Device Controller (Target PC)]
       |                                                    |
       | <--- UDP 9986 (Every 2.0s: client_sync_poll) ----- |  1) 상시 아웃바운드 비콘 송출
       |      (Registers client addr=(ip, udp_src_port))    |     (방화벽 SPI 상태 유지)
       |                                                    |
       | ==== Primary Path: Direct TCP 9988 ==============  |
       | ---- TCP Connect (timeout 1.1s / poll 0.9s) -----> |  2) TCP 9988 직접 명령 전송
       | ---- UTF-8 JSON Request (max 65,536 bytes) ------> |
       | <--- UTF-8 JSON Response ACK (max 65,536 bytes) -- |
       |                                                    |
       | ==== Fallback Path: UDP 9985 Firewall Bypass ====  |  (TCP 연결 실패/타임아웃 시에만)
       | ---- UDP Unicast (DISCOVERED addr & ip:9985) ----> |
       | ---- UDP Broadcast (255.255.255.255:9985) -------> |  3) target_ip 스코핑 검증 후 처리
       | <--- UDP Reply JSON (reply_to, target_ip) -------- |     (직접 소켓 또는 UDP 9986 허브 수신)
       |                                                    |
       | ==== Wake-on-LAN Path: UDP 9 & UDP 7 ============  |
       | ---- 102-byte Magic Packet (0xFF*6 + MAC*16) ----> |  4) NIC 하드웨어 기상
```

---

## 2. 전송 계층 및 와이어 프레이밍 규약 (Transport & Framing)

### 2.1 Channel A — TCP `9988` (주 명령 채널)
* **연결 수명주기**: 요청당 1연결(**Connection-per-Request**). 요청 JSON 전송 후 동일 소켓에서 응답 JSON을 수신하고 즉시 `close()`.
* **프레이밍 방식**: 별도의 길이 헤더(Length-prefix)나 개행 구분자 없이 **단일 UTF-8 JSON 객체 바이트 스트림**을 전송합니다.
* **수신 버퍼 및 파싱 루프**:
  * 서버(`main.py`)는 `SO_REUSEADDR=1`, `listen(16)`, 클라이언트별 데몬 스레드, 소켓 타임아웃 **`5.0s`**로 동작합니다.
  * 청크 크기 **`4096` bytes**, 최대 누적 크기 **`65,536` bytes (64 KiB)**.
  * 청크를 누적할 때마다 `utf-8` 디코딩 및 `json.loads()`를 시도하고, 완전한 JSON 객체가 파싱되는 즉시 루프를 종료하고 `process_network_payload()`를 실행합니다.
* **송신 타임아웃 및 네이티브 고속 경로**:
  * 일반 명령 기본 `tcp_timeout = 1.1s` (`1100ms`), 상태 조회(`query_status`) `tcp_timeout = 0.9s` (`900ms`).
  * Windows 네이티브 DLL(`CommanderTcpDispatcherNative.dll` -> `NativeSendRuleCommandWithAck`) 사용 시 non-blocking `connect()` + `select()`로 Windows 기본 21초 SYN 재시도 대기를 제거합니다. ACK 수신 버퍼 상한은 **`8192` bytes**입니다.
* **중복 실행 방지 규칙 (CRITICAL)**:
  * TCP 연결 및 페이로드 `send()`가 성공했으나 수신된 ACK 바이트가 비어 있는 경우(`len(ack_bytes) == 0`), **이미 명령이 전달되었을 수 있으므로 UDP `9985` 우회 채널로 재전송(폴백)하지 않고** `{"success": true, "message": "Delivered via TCP 9988 (empty ACK)"}`를 반환해야 합니다.
  * UDP 우회 채널(`send_via_bypass_channel`)은 오직 **TCP 연결 자체가 거부/실패/타임아웃(`ack_bytes is None` 또는 `socket` 예외)**된 경우에만 호출합니다.

### 2.2 Channel B — UDP `9986` (아웃바운드 비콘 및 비동기 ACK 허브)
* **송신 측(Device Controller)**:
  * 앱 시작 시 `start_outbound_sync_daemon()`이 **`2.0s` 간격**으로 `"type": "client_sync_poll"` JSON 페이로드를 송출합니다.
  * 송신 대상: LAN 브로드캐스트 `255.255.255.255:9986` (`<broadcast>`) + 로컬 테스트용 루프백 `127.0.0.1:9986`.
  * 네이티브 DLL(`NetBeaconEngine.dll` -> `NativeSendBroadcast`) 사용 시 브로드캐스트와 `127.0.0.1` 루프백을 한 번에 발송하므로 Python 소켓 브로드캐스트를 중복 호출하지 않습니다.
* **수신 측(Scheduler Hub)**:
  * `0.0.0.0:9986` 바인딩 (`SO_REUSEADDR=1`, `SO_BROADCAST=1`).
  * `NetBeaconEngine.dll` 활성화 시 **512-슬롯 인메모리 링버퍼(Ring Buffer, 패킷당 최대 `4096` bytes)**를 사용하며, 버퍼 초과 시 가장 오래된 패킷을 덮어쓰고 최신 비콘을 보존합니다. Python 폴백 버퍼는 `8192` bytes입니다.
  * `client_sync_poll` 수신 시 `DISCOVERED_CLIENTS[client_ip]`에 송신자의 실제 `(ip, src_port)` 튜플 `addr`을 저장합니다.
  * 수신 패킷에 `"reply_to"` 또는 `"success"` 키가 포함된 경우, `correlation_key = str(msg.get("target_ip") or addr[0])`로 `PENDING_RESPONSES` 대기 이벤트를 깨웁니다.

### 2.3 Channel C — UDP `9985` (방화벽 우회 역방향 채널)
Windows Defender 방화벽이나 조직 보안 정책(GPO)으로 TCP `9988` 인바운드가 차단된 환경에서도 제어하기 위한 채널입니다.
* **클라이언트 소켓 바인딩**:
  * `main.py`의 `start_outbound_sync_daemon()`은 동일 소켓을 `("", 9985)`에 바인딩하며(이미 사용 중이면 OS 임시 포트 `("", 0)`로 폴백), `settimeout(1.5)` 루프로 최대 `8192` bytes를 수신합니다.
  * 수신한 `9985` 소켓으로 응답 JSON(`reply_to`, `target_ip` 포함)을 요청자의 `addr`로 즉시 `sendto()` 회신합니다.
* **스케줄러 발송 경로 (`send_via_bypass_channel`)**:
  1. 페이로드에 `"target_ip": ip` 강제 주입 후 HMAC 서명.
  2. `PENDING_RESPONSES[ip]`에 `threading.Event` 등록.
  3. 다음 대상 주소로 UTF-8 JSON UDP 패킷 송출:
     * `DISCOVERED_CLIENTS[ip]["addr"]` (클라이언트가 `9986` 비콘을 보낼 때 사용한 실제 NAT/방화벽 펀칭 포트)
     * `(ip, 9985)` (이전 포트와 다를 경우 추가 유니캐스트)
     * 대상이 `127.0.0.1` / `localhost`가 아니면 `<broadcast>:9985` 추가 전송 (브로드캐스트 환경에서 NAT 차단 돌파 목적)
  4. **이중 대기**: 먼저 발신 UDP 소켓의 `recvfrom(8192)`를 최대 **`2.0s`** 대기하고, 타임아웃 시 `UDP 9986` 비콘 허브가 `PENDING_RESPONSES[ip]` 이벤트를 시그널링했는지 **`0.35s`** 추가 대기합니다.
* **다중 PC 브로드캐스트 오작동 차단 (`_is_payload_for_this_host`)**:
  * 브로드캐스트 UDP `9985` 패킷을 모든 PC가 수신할 수 있으므로, `target_ip` 필드가 비어있지 않으면 **반드시 자기 호스트와 일치할 때만 실행**하고 불일치 시 무응답(또는 `ignored: true`)으로 폐기합니다.
  * **일치 허용 조건 (대소문자 무시 `lower().strip()`)**:
    * 와일드카드: `""`, `"*"`, `"all"`, `"255.255.255.255"`
    * 루프백: `"127.0.0.1"`, `"localhost"`
    * 로컬 호스트 식별자: `socket.gethostname()`, `socket.getfqdn()`, `socket.gethostbyname_ex(hostname)[2]`의 모든 IP, `8.8.8.8:80` UDP connect 프로브로 추출한 기본 NIC IPv4 주소.

### 2.4 Channel D — UDP `9` / `7` (Wake-on-LAN)
* **매직 패킷 포맷**: `0xFF` × 6바이트 + 6바이트 MAC 주소 × 16회 반복 = **정확히 102바이트**.
* **전송 대상 라우트**: `("255.255.255.255", 9)`, `("255.255.255.255", 7)`, `(subnet_broadcast, 9)`, `(subnet_broadcast, 7)` (예: `192.168.0.255`), `(target_ip, 9)`. (`127.0.0.1` 제외)
* **50대 순차 기상(Staggered WOL)**: 전원 인가 서지(Inrush Current) 방지를 위해 PC 간 **`100ms ~ 1000ms`** 간격(기본 `250ms`)으로 순차 송출을 권장합니다.

---

## 3. 암호화, 디지털 서명 및 권한 검증 규약 (Security & Auth)

### 3.1 Canonical JSON HMAC-SHA256 서명 (`ScheduleCrypto`)
송신기(`_sign_envelope`)는 전송 직전 모든 요청 JSON에 `"signature"` 필드를 첨부합니다.

1. **서명 대상 직렬화 규칙**:
   * 페이로드에서 `"signature"` 키를 제외한 딕셔너리를 구성합니다.
   * **키 알파벳 순 정렬(`sort_keys=True`)** 및 **비ASCII 문자 이스케이프 비활성화(`ensure_ascii=False`)** 규칙으로 JSON 문자열을 생성하고 UTF-8로 인코딩합니다.
   * 참고: Python `json.dumps(obj, sort_keys=True, ensure_ascii=False)`의 기본 구분자는 `(", ", ": ")`입니다. 다른 언어(TS/Go/C#)로 구현할 경우 C/Python 참조 클라이언트와 바이트 단위로 동일한 서명을 생성하려면 키 정렬 + 콜론/콤마 뒤 공백 1칸 포맷 또는 표준 키-정렬 직렬화를 사용하십시오.
2. **HMAC 키 및 알고리즘**:
   * 알고리즘: **HMAC-SHA256**
   * 기본 공유 키 상수: `"PowerController_v2.9.1_Enterprise_SecKey_2026"`
   * 출력 형식: **소문자 64자리 16진수(Hex) 문자열** (예: `"a3f1...9c04"`).
   * 검증(`verify_schedule_signature`): 길이 64자 검사 후 상수 시간 비교(`constant_time_compare` / `hmac.compare_digest`, 대소문자 무관).
   * *참고*: 현재 `main.py` 수신부에서는 서명 유효 시 감사 로그를 기록하며, 레거시/서드파티 연동 호환을 위해 `signature`가 누락된 패킷도 토큰 인증이 통과하면 허용합니다(향후 엄격 모드 확장 시 서명 불일치 거부 가능).
3. **보관용 봉인 암호화 포맷 (`NativeEncryptSchedule` / `NativeDecryptSchedule`)**:
   * 바이너리 구조: `[16B Random Salt] + [32B HMAC-SHA256(key, plaintext)] + [XOR Ciphertext]` → **Base64 인코딩**.
   * 키스트림 파생: 블록 카운터 $i = 1, 2, \dots$ (4바이트 **Little-Endian** uint32)에 대해 `SHA256(key_utf8 || salt_16B || LE32(i))`를 순차 연결하여 평문과 XOR.

### 3.2 인증 토큰 vs 마스터 비상 복구 키 계층
* **사용자 보안 토큰 (`auth_token` / `server_token`)**:
  * 클라이언트가 설정(`settings.json` -> `network_auth_token`)에 저장한 공유 비밀키.
  * `server_token == ""` (미설정 공백 상태)이면 토큰이 일치하는 것으로 간주되어 제어 명령이 허용됩니다.
* **마스터 비상 복구 키 (`master_key`) 조회 우선순위**:
  1. 환경변수 `POWER_TIMER_MASTER_KEY` (비어 있지 않을 때)
  2. 실행 작업 디렉터리의 `./power_master_key.txt` 파일 내용(공백 trim)
  3. 기본 내장 상수: `"PowerRescue#2026!Admin"`
* **마스터 권한 판정 (`is_master_authorized`)**:
  * `payload.master_key == master_actual` **OR** `payload.auth_token == master_actual` 인 경우 `True`.
  * 마스터 권한이 `True`이면 클라이언트의 기존 `server_token` 일치 여부를 우회하고 제어 및 토큰 복구/조회를 수행할 수 있습니다.

### 3.3 `action`별 보안 및 수신 잠금(`recv_enabled`) 권한 매트릭스

클라이언트 UI의 **'원격 예약 수신(`network_receive_enabled`)'** 체크박스가 **해제(`false`)**되어 있어도 토큰 설정/조회 및 상태 폴링은 무조작으로 동작해야 합니다.

| `action` 값 | `is_master_authorized` 필요 | `auth_token` 검사 | `recv_enabled == True` 필요 | 비고 |
| :--- | :---: | :---: | :---: | :--- |
| `emergency_reset_token` | **필수** | N/A (`master_key` 사용) | 불필요 (우회) | 분실 시 `new_token`으로 강제 초기화/재설정 |
| `query_token` | **필수** | N/A (`master_key` 사용) | 불필요 (우회) | 현재 클라이언트 `server_token` 원격 조회 |
| `set_token` | 선택 (기존 토큰 분실 시 필수) | 기존 `server_token` 있으면 일치 필수 | 불필요 (우회) | 원격 토큰 푸시 및 `settings.json` 영구 저장 |
| `clear_schedules` | 선택 (토큰 우회) | `server_token` 있으면 일치 필수 | **불필요** | 등록된 모든 스케줄 규칙 삭제 (`count: 0`) |
| `query_status` | 선택 (토큰 우회) | `server_token` 있으면 일치 필수 | **불필요** | 실시간 상태·타이머·`receiver_enabled` 반환 |
| `verify_token` | 선택 (토큰 우회) | `server_token` 있으면 일치 필수 | **불필요** | 토큰 유효성 및 보호 여부(`token_protected`) 확인 |
| `immediate_power` | 선택 (토큰 우회) | `server_token` 있으면 일치 필수 | **필수 (`True`)** | 즉시 전원/화면/잠금/알람 실행 (`1.2s` ACK 지연 후 워커 실행) |
| `register_schedule` *(기본값)* | 선택 (토큰 우회) | `server_token` 있으면 일치 필수 | **필수 (`True`)** | 새 스케줄 규칙 추가 또는 덮어쓰기 |

---

## 4. 전체 JSON 메시지 스키마 (Wire Message Schemas)

> **공통 요청 필드**:
> * `target_ip` (`string`, 선택/권장): 대상 PC IPv4 (UDP `9985` 브로드캐스트 스코핑에 필수)
> * `signature` (`string`, 권장): 64자리 소문자 Hex HMAC-SHA256 서명
>
> **공통 응답 필드**:
> * `success` (`boolean`): 성공 여부
> * `message` (`string`, 선택): 한국어/영어 상태 설명
> * `device` (`string`, 선택): 호스트명 (`socket.gethostname()`)
> * *(UDP 9985 회신 시 자동 부착)* `reply_to` (`string`: 요청 `action`), `target_ip` (`string`)

---

### 4.1 아웃바운드 비콘 (`client_sync_poll` — Client → Scheduler UDP `9986`)
2.0초마다 브로드캐스트되는 클라이언트 생존·텔레메트리 패킷입니다.

```json
{
  "type": "client_sync_poll",
  "client_ip": "192.168.0.105",
  "hostname": "LAB-PC-05",
  "mac": "AA:BB:CC:DD:EE:05",
  "has_token": true,
  "receiver_enabled": true,
  "rules_count": 3,
  "timer_running": true,
  "timer_paused": false,
  "remaining_seconds": 1420,
  "active_mode": "shutdown"
}
```

---

### 4.2 `register_schedule` (예약 규칙 등록 / 프로필 배포 — 기본 `action`)

#### 요청 (Request)
```json
{
  "action": "register_schedule",
  "target_ip": "192.168.0.105",
  "auth_token": "my-lab-secret",
  "overwrite": false,
  "label": "방과후 컴퓨터실 일괄 종료",
  "type": "weekly",
  "mode": "shutdown",
  "time": "17:30",
  "days": [1, 2, 3, 4, 5],
  "interval_min": 0,
  "force_close": true,
  "warning_message": "방과후 일과 종료: 30초 후 PC가 종료됩니다.",
  "grace_period_sec": 30,
  "allow_delay": true,
  "warning_beep": true,
  "idle_only": false,
  "idle_minutes": 15,
  "clean_temp": true,
  "pre_command": "",
  "signature": "<64-char-hmac-hex>"
}
```

| 필드 | 타입 | 기본값 | 허용값 / 상세 규약 |
| :--- | :--- | :--- | :--- |
| `action` | string | `"register_schedule"` | 생략 시에도 `"register_schedule"`로 처리됨 |
| `auth_token` | string | `""` | 클라이언트 보안 토큰 (또는 마스터 키) |
| `overwrite` | boolean | `false` | `true`면 기존 규칙 전체를 대체(`[new_rule]`), `false`면 `append`. **프로필 일괄 배포 시 첫 번째 규칙만 `overwrite: true`, 이후 규칙은 `false`로 순차 전송** |
| `label` | string | `"원격 예약"` | UI 표시용 규칙 이름 |
| `type` | string | `"daily"` | `"daily"` \| `"weekly"` \| `"once"` \| `"interval"` |
| `mode` | string | `"shutdown"` | `"shutdown"` \| `"reboot"` \| `"restart"` \| `"sleep"` \| `"screenoff"` \| `"lock"` \| `"logout"` \| `"alarm"` |
| `time` | string | `"23:00"` | 24시간 `"HH:MM"` 형식 (예: `"08:50"`, `"17:30"`) |
| `days` | number[] | `[0,1,2,3,4,5,6]` | **⚠️ 중요 요일 규약**: 수신 엔진(`main.py` L3469) 및 React 웹앱(`src/types.ts`)은 **`0 = 일요일(Sun), 1 = 월요일(Mon), ..., 6 = 토요일(Sat)`** (`(python_weekday + 1) % 7`, JS `Date.getDay()`와 동일)을 기준으로 평가합니다. 즉, 평일(월~금)은 **`[1, 2, 3, 4, 5]`**입니다.<br>*(주의: 레거시 `network_scheduler.py` v2.9.2 UI 체크박스 라벨이 월~일을 인덱스 0~6으로 매핑하는 역사적 차이가 있으므로, 신규 앱 작성 시 반드시 수신측 기준 `0=일..6=토`를 따르십시오.)* |
| `force_close` | boolean | `true` | 강제 종료(`/f`) 플래그 |
| `grace_period_sec` | number | `10` | 사전 경고 카운트다운 초 (`5`, `10`, `15`, `30`, `60`, `120` 등) |
| `warning_message` | string | `""` | 경고 팝업 안내 문구 |
| `allow_delay` | boolean | `true` | 사용자에게 10분 연기/취소 버튼 허용 여부 |
| `warning_beep` | boolean | `true` | 카운트다운 경고음 재생 여부 |
| `idle_only` | boolean | `false` | `true`일 경우 `idle_minutes` 이상 사용자 입력이 없을 때만 실행 |
| `idle_minutes` | number | `15` | 유휴 상태 판정 기준(분) |
| `clean_temp` | boolean | `false` | 실행 전 `%TEMP%` 임시 파일 정리 여부 |
| `pre_command` | string | `""` | 전원 동작 직전 실행할 쉘 명령어 |

#### 응답 (Response) & 클라이언트 알림 동작
* 성공: `{"success": true, "message": "...", "count": 3}`
* 실패 (`recv_enabled == false`): `{"success": false, "message": "Remote schedule receiver is disabled on client..."}`
* **수신측 알림창 동작**: `register_schedule` 성공 시 클라이언트(`main.py`)는 비차단 토스트 팝업(`show_network_rule_notification_modal`)으로 규칙 정보를 **30초간 표시한 뒤 자동으로 닫습니다**(다중 규칙 일괄 배포 시 이전 창은 자동 교체되어 겹치지 않음).

---

### 4.3 `immediate_power` (즉시 원격 전원 제어)

#### 요청 (Request)
```json
{
  "action": "immediate_power",
  "target_ip": "192.168.0.105",
  "power_cmd": "reboot",
  "force": true,
  "grace_period_sec": 3,
  "auth_token": "my-lab-secret",
  "signature": "<64-char-hmac-hex>"
}
```

#### `power_cmd` 정규화 매핑 테이블 (`main.py` L7156~L7178)
수신 엔진은 대소문자 구분 및 공백 제거 후 아래 별칭을 표준 명령(`norm_cmd`)으로 정규화합니다:

| 수신 `power_cmd` 입력값 (별칭 포함) | 정규화(`norm_cmd`) | 동작 및 비고 |
| :--- | :--- | :--- |
| `"restart"`, `"reboot"`, `"다시시작"`, `"다시 시작"` | `"reboot"` | OS 재시작 (`grace_period_sec` 최소 `0`초, 기본 `3`초) |
| `"sleep"`, `"절전"`, `"절전모드"`, `"절전 모드"` | `"sleep"` | 디스크 동기화(`pre_shutdown_sync`) 후 S3 절전 |
| `"screenoff"`, `"screen_off"`, `"화면끄기"`, `"화면 끄기"` | `"screenoff"` | 모니터 전원 끄기 (`SC_MONITORPOWER=2`) |
| `"lock"`, `"화면잠금"`, `"화면 잠금"` | `"lock"` | 워크스테이션 잠금 (`LockWorkStation`) |
| `"logout"`, `"logoff"`, `"signout"`, `"sign_out"`, `"로그아웃"` | `"logout"` | 현재 세션 로그아웃 |
| `"alarm"`, `"알람"`, `"긴급알람"`, `"긴급 알람"` | `"alarm"` | 원격 알람 팝업 및 알림음 |
| 그 외 기본값 (`"shutdown"` 등) | `"shutdown"` | 디스크 동기화 후 시스템 전원 종료 |

> **중요 타이밍 노트**: 수신측은 즉시 전원 워커 스레드에서 **`1.2s` 대기(`time.sleep(1.2)`)** 후 OS 전원 API를 실행합니다. 이는 TCP/UDP 응답 ACK 패킷이 네트워크 소켓을 완전히 빠져나가기 전에 PC가 종료·절전되는 것을 방지하기 위함입니다.

#### 응답 (Response)
```json
{
  "success": true,
  "message": "Immediate [Reboot] command received from admin (192.168.0.10). Executing in 3s.",
  "power_cmd": "reboot",
  "device": "LAB-PC-05"
}
```

---

### 4.4 `query_status` (원격 상태 및 타이머 폴링)

#### 요청
```json
{
  "action": "query_status",
  "target_ip": "192.168.0.105",
  "auth_token": "my-lab-secret",
  "signature": "<64-char-hmac-hex>"
}
```

#### 응답
```json
{
  "success": true,
  "count": 3,
  "receiver_active": true,
  "receiver_enabled": true,
  "device": "LAB-PC-05",
  "mac": "AA:BB:CC:DD:EE:05",
  "timer_running": true,
  "timer_paused": false,
  "remaining_seconds": 1418,
  "active_mode": "shutdown"
}
```
* *참고*: `timer_running`이 `false`이면 `remaining_seconds`는 `0`, `active_mode`는 `""`가 반환됩니다. 레거시 호환을 위해 `receiver_active`와 `receiver_enabled` 두 키를 모두 포함합니다.

---

### 4.5 `clear_schedules` (원격 스케줄 일괄 초기화)
* **요청**: `{"action": "clear_schedules", "target_ip": "...", "auth_token": "..."}`
* **응답**: `{"success": true, "message": "...", "count": 0}`

---

### 4.6 `verify_token` (보안 토큰 검증)
* **요청**: `{"action": "verify_token", "target_ip": "...", "auth_token": "..."}`
* **응답**:
```json
{
  "success": true,
  "message": "Security Token Verified: ...",
  "token_protected": true,
  "device": "LAB-PC-05"
}
```

---

### 4.7 `set_token` (원격 보안 토큰 설정/변경)
* **요청**: `{"action": "set_token", "target_ip": "...", "auth_token": "<기존토큰 또는 마스터키>", "new_token": "<새토큰>"}`
* **동작**: 기존 `server_token`이 공백(`""`)이면 `auth_token` 없이도 설정 가능하며, 기존 토큰이 존재하면 `auth_token == server_token` 또는 `is_master_authorized`가 참이어야 갱신됩니다. `recv_enabled == false` 상태에서도 작동합니다.
* **응답**: `{"success": true, "message": "...", "device": "LAB-PC-05"}`

---

### 4.8 `emergency_reset_token` & `query_token` (마스터 비상 복구)
* **`emergency_reset_token` 요청**: `{"action": "emergency_reset_token", "target_ip": "...", "master_key": "PowerRescue#2026!Admin", "new_token": ""}`
  * 응답: `{"success": true, "message": "...", "device": "LAB-PC-05", "new_token": ""}`
* **`query_token` 요청**: `{"action": "query_token", "target_ip": "...", "master_key": "PowerRescue#2026!Admin"}`
  * 응답: `{"success": true, "message": "...", "token": "current-secret", "device": "LAB-PC-05"}`

---

## 5. 50대 컴퓨터실 병렬 관제 및 CSV 스키마 가이드

### 5.1 병렬 스캔 및 일괄 배포 권고 규격
1. **LAN / 대역 스캔 (`_scan_ip_list`)**:
   * 최대 **32 스레드**(`ThreadPoolExecutor(max_workers=32)`), TCP `9988` `connect_ex` 타임아웃 **`0.35s`** + 선택적 ICMP/ARP 네이티브 스캔(`280ms`).
   * TCP 포트가 닫혀 있더라도 `UDP 9986` 비콘을 **최근 90초 이내**에 수신한 이력이 있으면 온라인으로 간주하고 우회 채널(`UDP 9985`)로 제어합니다.
2. **명령 일괄 병렬 전송 (`_execute_parallel_batch`)**:
   * 워커 풀 크기: `min(24, max(4, len(target_ips)))`.
   * 실패 목록(`failed_targets`)을 별도 추적하여 **원클릭 재시도(Retry Failed Only)** 기능을 제공하는 것을 권장합니다.
3. **실시간 텔레메트리 폴링**:
   * **15초 주기**로 전체 등록 PC에 `query_status` 병렬 폴링 수행(UI에서는 매 1초마다 `remaining_seconds`를 로컬 감산 보간하여 부드러운 카운트다운 표시).

### 5.2 좌석·장비 CSV 일괄 등록/내보내기 포맷 (RFC-4180, UTF-8 with BOM)
```csv
seat_no,ip,mac,hostname,group,row,col,memo
01,192.168.10.101,AA:BB:CC:DD:EE:01,LAB1-PC01,grp_lab1,1,1,앞줄 좌측
02,192.168.10.102,AA:BB:CC:DD:EE:02,LAB1-PC02,grp_lab1,1,2,
```
* 허용 컬럼 별칭: `seat_no`(`seat`), `ip`(`ip_address`, `host_ip`), `mac`(`mac_address`), `hostname`(`host`, `pc_name`), `group`, `row`, `col`, `memo`(`note`).

---

## 6. 웹/데스크톱 시뮬레이터 브리지 규약 (`src/types.ts`)

React/Electron 등 웹 기반 UI 또는 데스크톱 시뮬레이터와 호스트 상태를 양방향 동기화할 때 아래 TypeScript 인터페이스를 준수합니다.

```ts
export type LabDeviceStatus = 'online' | 'offline' | 'failed';

export interface HostControlCommand {
  kind: 'power' | 'profile' | 'poll' | 'clear';
  cmd?: string;        // 'shutdown' | 'reboot' | 'restart' | 'sleep' | 'screenoff' | 'lock' | 'logout' | 'alarm'
  authToken?: string;
  masterKey?: string;
  rulesAdded?: number;
}

export interface HostControlBridge {
  networkReceiveEnabled: boolean;
  hostAuthToken: string;
  masterRecoveryKey: string;
  onExecuteHostCommand: (command: HostControlCommand) => { ok: boolean; message: string };
}

export interface LabDevice {
  ip: string;
  seatNo: string;
  hostname: string;
  mac: string;
  group: string;
  row: number;
  col: number;
  memo?: string;
  isSelf?: boolean;
  status: LabDeviceStatus;
  latencyMs?: number;
  rulesCount: number;
  timerRunning?: boolean;
  timerPaused?: boolean;
  remainingSeconds?: number;
  activeMode?: string;
  lastAck?: string;
  lastError?: string;
}
```
* **자기 자신(`isSelf: true`) PC 제어 규칙**: `HostControlBridge`는 `command.kind !== 'poll'`일 때 실제 `networkReceiveEnabled` 및 토큰/마스터키를 검증하여(Python `main.py`의 `process_network_payload`와 동일 의미론) 로컬 타이머/규칙/전원 상태를 반영합니다.

---

## 7. AI 구현용 최소 참조 코드 (Reference Implementations)

### 7.1 Python 최소 호환 송신 클라이언트 (TCP 9988 + HMAC + Empty-ACK 안전 처리)
```python
import hmac, hashlib, json, socket

CRYPTO_KEY = b"PowerController_v2.9.1_Enterprise_SecKey_2026"

def sign_payload(payload: dict) -> dict:
    env = {k: v for k, v in payload.items() if k != "signature"}
    canonical = json.dumps(env, sort_keys=True, ensure_ascii=False).encode("utf-8")
    env["signature"] = hmac.new(CRYPTO_KEY, canonical, hashlib.sha256).hexdigest()
    return env

def send_tcp_command(ip: str, payload: dict, port: int = 9988, timeout: float = 1.1) -> dict:
    env = dict(payload)
    env.setdefault("target_ip", ip)
    raw = json.dumps(sign_payload(env), ensure_ascii=False).encode("utf-8")

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(timeout)
        s.connect((ip, port))
        s.sendall(raw)
        chunks, total = [], 0
        while total < 65536:
            chunk = s.recv(4096)
            if not chunk:
                break
            chunks.append(chunk)
            total += len(chunk)
            try:
                return json.loads(b"".join(chunks).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
        if chunks:
            return json.loads(b"".join(chunks).decode("utf-8"))
        return {"success": True, "message": "Delivered via TCP 9988 (empty ACK)"}
```

### 7.2 Node.js / TypeScript 최소 호환 송신 클라이언트
```ts
import crypto from 'node:crypto';
import net from 'node:net';

const CRYPTO_KEY = 'PowerController_v2.9.1_Enterprise_SecKey_2026';

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(', ')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => k !== 'signature' && obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}: ${canonicalJson(obj[k])}`).join(', ')}}`;
}

export function signEnvelope(payload: Record<string, unknown>): Record<string, unknown> {
  const env: Record<string, unknown> = { ...payload };
  delete env.signature;
  // Python json.dumps(..., sort_keys=True, ensure_ascii=False)와 바이트 단위 일치
  const canonical = canonicalJson(env);
  const signature = crypto.createHmac('sha256', CRYPTO_KEY).update(canonical, 'utf8').digest('hex');
  return { ...env, signature };
}

export function sendTcpCommand(
  ip: string,
  payload: Record<string, unknown>,
  port = 9988,
  timeoutMs = 1100
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const env = signEnvelope({ target_ip: ip, ...payload });
    const raw = Buffer.from(JSON.stringify(env), 'utf8');
    const client = net.createConnection({ host: ip, port });
    const chunks: Buffer[] = [];
    let settled = false;

    client.setTimeout(timeoutMs);
    client.on('connect', () => client.write(raw));
    client.on('data', (chunk) => {
      chunks.push(chunk);
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        settled = true;
        client.destroy();
        resolve(parsed);
      } catch {
        // 더 많은 청크 대기
      }
    });
    client.on('end', () => {
      if (settled) return;
      settled = true;
      if (chunks.length === 0) {
        resolve({ success: true, message: 'Delivered via TCP 9988 (empty ACK)' });
      } else {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (err) {
          reject(err);
        }
      }
    });
    client.on('timeout', () => {
      if (!settled) {
        settled = true;
        client.destroy();
        reject(new Error(`TCP ${ip}:${port} timeout`));
      }
    });
    client.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}
```

> **TypeScript 직렬화 주의**: 위 `canonicalJson()`은 중첩 객체·배열·한글 문자열에 대해서도 Python의 `json.dumps(obj, sort_keys=True, ensure_ascii=False)`와 동일한 `", "` / `": "` 공백 규격을 출력하므로 `ScheduleCrypto.dll` 및 `main.py`와 바이트 단위로 동일한 HMAC 서명을 생성합니다.

---

## 8. 호환성 검증 체크리스트 (Compliance Test Checklist)

외부 AI가 새 클라이언트 또는 수신 에이전트를 구현한 뒤 반드시 통과해야 하는 최소 검증 항목 8가지입니다:

1. **분할 TCP 프레임 조립**: `100 bytes`씩 의도적으로 쪼개 보낸 JSON(`register_schedule`)이 TCP `9988`에서 오류 없이 파싱되고 `{"success": true}`를 회신하는지 확인.
2. **Empty ACK 중복 방지**: 서버가 payload 수신 후 응답 없이 `close()` 했을 때 클라이언트가 UDP `9985`로 재전송하지 않는지 확인.
3. **서명 일관성**: `ScheduleCrypto` 기본 키로 생성한 `signature`가 Python `verify_schedule_signature()` 및 `ScheduleCrypto.dll`에서 `True`로 검증되는지 확인.
4. **수신 잠금 예외 동작**: 클라이언트의 `receiver_enabled == false` 상태에서 `register_schedule` 및 `immediate_power`는 거부되지만, `set_token`, `query_status`, `verify_token`, `clear_schedules`, `emergency_reset_token`, `query_token`은 정상 응답하는지 확인.
5. **UDP `9985` 다중 호스트 격리**: `target_ip`가 다른 PC의 IP로 지정된 브로드캐스트 패킷을 수신했을 때 무시하고 실행하지 않는지 확인.
6. **UDP `9986` → `9985` 방화벽 우회 왕복**: 클라이언트가 송출한 `client_sync_poll`을 스케줄러가 수신해 `addr`을 학습한 뒤, TCP `9988`이 막힌 상태에서 UDP `9985`로 `query_status`를 보내 응답을 받는지 확인.
7. **요일 인덱싱 일치**: 평일 규칙(`월~금`) 전송 시 수신측 `days` 배열이 `[1, 2, 3, 4, 5]`(`0=일..6=토`)로 평가되는지 확인.
8. **WOL 매직 패킷 길이**: 생성된 WOL UDP 페이로드가 정확히 `102 bytes`(`0xFF * 6 + MAC * 16`)인지 확인.
