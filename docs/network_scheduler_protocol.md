# PowerController ↔ PowerNetworkScheduler 네트워크 연결 및 프로토콜 명세서 (AI-Ready Specification v3.0.1 Commercial · Protocol `proto_ver: "3.0"`)

> **목적 (Purpose)**
> 본 문서는 상용 C++20 **PowerController(`PowerController.exe` 수신 에이전트)**, **PowerNetworkScheduler(`PowerNetworkScheduler.exe` 관제 타워)**, 그리고 **Win32+WebView2 / 웹 시뮬레이터 브리지(`cppWebViewBridge.ts` & `HostControlBridge`)** 간의 **Commercial Protocol v3.0 (`proto_ver: "3.0"`)** 암호화 통신 규약, 리플레이 방어, HWID 라이선스 쿼터, 와이어 프레이밍(Wire Framing) 및 페이로드 스키마를 정의합니다.
> 외부 AI 코딩 에이전트 또는 개발자가 원본 소스코드를 열람하지 않고도 **100% 호환되는 v3.0 클라이언트·컨트롤러·모니터링 앱을 즉시 구현**할 수 있도록 모든 상수, 포트, 암호화 바이트 레이아웃, 검증 규칙을 명시합니다.

> **v3.0.0 Commercial Breaking Change Notice**:
> - **`proto_ver: "3.0"` 필수 강제**: 구버전 `v2.9.x` 평문/레거시 서명 패킷은 `ReplayGuard`에서 즉시 거부(`UnsupportedProtocolVersion`)됩니다.
> - **Mandatory HMAC-SHA256 + Authenticated Seal**: 모든 TCP `9988`, TCP `9989`, UDP `9986`, UDP `9985` 페이로드는 `[16B Salt][32B HMAC][Keystream Ciphertext]`(Base64)로 봉인되며 `CanonicalSigningString`에 대한 64자리 HMAC-SHA256 서명이 필수입니다.
> - **Anti-Replay Guard**: `±60s` UTC 타임스탬프 윈도우 검증 및 `120s` TTL / `8192`-슬롯 `msg_id` 논스 캐시로 중복 재전송을 100% 차단합니다.
> - **HWID Seat Quota**: 스케줄러 병렬 배치 디스패처 및 순차 WOL은 활성 `PCR3` 라이선스(`TRIAL` 5대, `PRO` 50대, `ENTERPRISE` 무제한) 대수를 초과하는 전송을 사전 차단합니다.

---

## 1. 시스템 구성 요소 및 포트 매트릭스 (Topology & Ports)

| 컴포넌트 | 역할 (Role) | 바인딩/송신 포트 | 설명 |
| :--- | :--- | :--- | :--- |
| **`PowerController.exe`** (`cpp/apps/power_controller_main.cpp`) | C++20 수신 에이전트 + WebView2 UI 호스트 | **TCP `9988`** (Inbound `0.0.0.0`)<br>**TCP `9989`** (Outbound Persistent Session)<br>**TCP `9990`** (Outbound Pairing Confirmation)<br>**UDP `9985`** (Inbound Bypass Listener)<br>**UDP `9986`** (Outbound 2.0s Signed Beacon, Multi-NIC) | 동일 PC(`shared_local_secret.dat`) 자동 연동 또는 P-256 ECDH+SAS 승인 페어링 후 TCP `9989` 상시 양방향 세션을 유지하며, `EnvelopeV3` 검증 후 12대 네이티브 DLL 실행·원격 타이머/규칙 실시간 동기화 수행 |
| **`PowerNetworkScheduler.exe`** (`cpp/apps/network_scheduler_main.cpp`) | C++20 관제 타워 + WebView2 UI 호스트 | **TCP `9988`** (Outbound `connect` 1.5s)<br>**TCP `9989`** (Inbound `0.0.0.0` Persistent Session Hub)<br>**TCP `9990`** (Inbound `0.0.0.0` ECDH Pairing Listener)<br>**UDP `9986`** (Inbound Signed Beacon Hub)<br>**UDP `9985`** (Outbound Unicast/Broadcast)<br>**UDP `9`, `7`** (Outbound Multi-NIC Staggered WOL) | 24스레드 병렬 디스패처(`dispatchBatchV3`), `PCR3` 좌석 쿼터, LAN 자동 탐지(`lan_discover`) 및 전용 TCP `9990` P-256 ECDH 페어링 허브, 25s stale 호스트 리퍼, 오프라인 대기 명령 큐(`pending_queue_v3.json`) 자동 전달, 실시간 규칙 조회/동기화 및 원격 타이머 제어 |
| **WebView2 Hybrid & Express Bridge** (`cppWebViewBridge.ts` · `Win32WebView2Host` · `server.ts`) | UI ↔ C++20 / Node API & WebSocket 브리지 | `window.chrome.webview.postMessage` + `postEventToWebView` / `/api/fleet/*` · `/ws/fleet` | React UI와 네이티브/서버 엔진 간 실시간 푸시(`subscribeCppHostEvents` · RFC 6455 `/ws/fleet`), 라이선스·페어링·대기 큐·원격 규칙/타이머 동기화 수행 |

### 1.1 통신 채널 우선순위 및 시퀀스 다이어그램

```text
[PowerNetworkScheduler.exe (Admin PC)]              [PowerController.exe (Target PC)]
       |                                                    |
       | ==== Auto-Link / Pairing Phase ==================  |
       |   (Same PC) %LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat 자동 공유
       |   (Remote)  UDP 9986 / TCP 9988 pairing_op=lan_discover ---> 에이전트 응답 (lan_discover_ack)
       |   ---- pairing_op=pair_request (P-256 pubkey, SAS) ---------> 사용자 설정창 승인/거절
       |   <--- pairing_op=pair_confirm (TCP 9990) ------------------- ECDH 래핑키로 site_secret 복호화
       |                                                    |
       | ==== Primary Real-Time Path: TCP 9989 Session ===  |
       | <--- Persistent TCP 9989 Connect & session_auth -- |  1) 페어링 완료/기동 시 상시 세션 체결
       | <--- EnvelopeV3 Push (timer_state, rules_list) --- |  2) 실시간 타이머·규칙 변화 즉시 푸시
       | ---- EnvelopeV3 Push (timer_control, rules_sync)-> |  3) 일시정지·재개·취소·규칙 반영
       | ---- Flush Offline Pending Queue (on connect) ---> |  4) 부팅/재연결 시 대기 명령 자동 전달
       |                                                    |
       | <--- UDP 9986 (Every 2.0s: Multi-NIC Signed Beacon)|  5) 다중 NIC 브로드캐스트 + 큐 자동 전달 트리거
       |                                                    |
       | ==== Direct RPC / Fallback Paths ================  |
       | ---- TCP 9988 Direct EnvelopeV3 (per-request) ---> |  6) 즉시 배치/규칙 질의 (실패 시 UDP 9985 폴백)
       | ---- Wake-on-LAN (UDP 9 & 7 Multi-NIC 102B) -----> |  7) 다중 어댑터 브로드캐스트 순차 기상
```

---

## 2. 전송 계층 및 와이어 프레이밍 규약 (`NetV3Transport`)

### 2.1 Channel A — TCP `9988` (주 명령 채널)
* **연결 수명주기**: 요청당 1연결(**Connection-per-Request**). v3.0 봉투 송신 후 동일 소켓에서 v3.0 서명된 ACK 봉투를 수신하고 `shutdown(SD_BOTH)` / `close()`.
* **프레이밍 방식**: 길이 헤더 없이 단일 UTF-8 JSON 객체 바이트 스트림 전송 (최대 **`65,536` bytes**).
* **수신 타임아웃 & 다중 스레드 워커**:
  * 서버는 `SO_REUSEADDR=1`, `listen(64)`, 소켓 IO 타임아웃 `2500ms` (기본값), 요청당 워커 스레드로 처리합니다.
  * 클라이언트는 `connect_timeout_ms = 1500`, `io_timeout_ms = 2500`을 사용합니다 (`dispatchBatchV3`는 `min(24, targets.size())` 워커).
* **ACK 보안 규칙 (CRITICAL)**:
  * TCP `9988` 응답(ACK) 역시 **유효한 `EnvelopeV3` 봉투(`proto_ver: "3.0"`)**여야 하며, 송신 측(`sendTcpCommandV3`)은 수신한 ACK 봉투를 `replayGuard.verifyAndUnseal()`로 검증한 뒤에만 성공으로 인정합니다.
  * `connect()` 실패 시에만 `UDP 9985` 우회 채널로 폴백합니다.

### 2.2 Channel B — UDP `9986` (아웃바운드 서명 비콘 허브)
* **송신 측(`PowerController.exe`)**: `2.0s` 간격으로 `sendUdpBeaconV3()` 호출.
  * 평문 텔레메트리 예시:
    `{"type": "beacon", "proto_ver": "3.0", "hwid": "PC30-...", "tier": "TRIAL", "rules_count": 2, "port": 9988}`
  * 평문 역시 `EnvelopeV3`로 봉인·HMAC 서명되어 전송됩니다.
* **수신 측(`PowerNetworkScheduler.exe`)**: `0.0.0.0:9986` (`SO_REUSEADDR=1`, `SO_BROADCAST=1`)에서 수신 후 `ReplayGuard` 검증 통과 시에만 `FleetHostRecord`를 갱신합니다.

### 2.3 Channel C — UDP `9985` (방화벽 우회 역방향 채널 & 다중 호스트 격리)
* Windows Defender 방화벽/GPO로 TCP `9988` 인바운드가 차단된 환경에서 동작합니다.
* **`NetV3Transport::isLocalTargetMatch(target_ip)` 규약**:
  * `local_bind_ip_` 기본값은 **`"auto"`**입니다 (`setLocalBindIp("127.0.0.1")` 등으로 특정 IP 강제 고정 가능).
  * 허용 조건:
    * 와일드카드: `""`, `"*"`, `"all"`, `"255.255.255.255"`
    * 루프백: `"127.0.0.1"`, `"localhost"` (단, `local_bind_ip_`가 명시적 IPv4로 고정된 경우 해당 IP와 일치할 때만 허용)
    * `"auto"` 모드: OS 네트워크 어댑터(`GetAdaptersAddresses` on Windows / `getifaddrs` on POSIX)에 바인딩된 모든 IPv4 유니캐스트 주소 목록과 대조하여 실제 LAN IP가 정확히 일치할 때만 수락하고 타 PC 대상 패킷은 폐기합니다.

### 2.4 Channel D — UDP `9` / `7` (Wake-on-LAN)
* **매직 패킷 포맷**: `0xFF × 6` + 6바이트 MAC 주소 × 16회 = **정확히 102바이트**.
* **유효성 검증**: `inet_pton(AF_INET, broadcast_ip, ...)` 반환값이 `1`이 아니면 즉시 `false`를 반환하여 잘못된 브로드캐스트 주소를 거부합니다.
* **순차 기상(Staggered WOL) & 다중 NIC 전파**: `dispatch_wol_batch` 호출 시 `LicenseEngine::enforceSeatQuota(macs.size())` 검증 후 `100ms ~ 1000ms` 간격으로 `enumerateSubnetBroadcasts()` 전체 서브넷 브로드캐스트 주소로 송출합니다.

### 2.5 Channel E — TCP `9989` (상시 양방향 실시간 세션)
* **연결 수명주기**: `PowerController.exe`가 `startSessionClient()`로 `PowerNetworkScheduler.exe`(`startSessionServer(9989)`)에 장수명 TCP 소켓을 연결하고, 동일 PC 연동 또는 페어링이 완료되어 있는 동안 연결을 유지·자동 재접속(`3~15s` 백오프)합니다.
* **와이어 프레이밍 (NDJSON `EnvelopeV3`)**: 개행(`\n`)으로 구분된 JSON 라인 프레임(`max 65,536B`)을 송수신하며, 모든 프레임은 `EnvelopeV3`로 서명·암호화되어 `ReplayGuard` 검증을 거칩니다.
* **세션 핸드셰이크 및 이벤트**:
  1. 클라이언트 연결 직후 `{"type":"session_auth","hwid":...,"hostname":...,"tcp_port":9988}` 송신 → 스케줄러 `session_auth_ack` 회신 및 오프라인 대기 명령 큐 자동 플러시(`flushPendingQueueForHost`).
  2. 양방향 비동기 프레임: `timer_state`, `rules_list`, `timer_control`, `rules_sync`, `ping`/`pong`.

### 2.6 Channel F — 동일 PC 자동 연동 · LAN 자동 탐지 & P-256 ECDH SAS 페어링
* **동일 PC 자동 연동(`resolveSamePcSiteSecret`)**:
  * 두 앱이 같은 Windows PC에서 실행될 때 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat` 앵커를 통해 CSPRNG `site_secret` 및 스케줄러 루프백 엔드포인트를 자동 공유하여 별도 키 입력 없이 즉시 연결(`same_pc_linked: true`)됩니다.
* **원격 LAN 자동 탐지 및 P-256 ECDH + 4자리 SAS 페어링 (`pairing_op`)**:
  * `NetV3Transport`는 페어링 미완료 상태의 평문 요청 중 **오직 화이트리스트 `pairing_op`**(`lan_discover`, `pair_request`, `pair_confirm`, `pair_status`)만 허용하며, `cipher_payload`나 일반 제어 필드(`cmd`)가 포함된 비봉인 패킷은 즉시 차단합니다.
  * **절차**:
    1. 스케줄러가 UDP `9986`/TCP `9988`로 `pairing_op="lan_discover"` 탐색 → 실행 중인 `PowerController`가 `"app_role":"client"` 포함한 `lan_discover_ack` 응답(`hwid`, `hostname`, `mac`, `paired`, `same_pc_linked`).
    2. 스케줄러가 임시 NIST P-256 공개키(`pubkey_hex`)와 `pair_request` 전송(전용 TCP **`9990`** 페어링 리스너 포트 안내 포함) → 클라이언트도 임시 P-256 키쌍 생성 및 `client_pubkey_hex` 응답. 양측은 동일 결정론적 **4자리 SAS 확인 코드**(`computePairingSasCode`)를 도출.
    3. 일반 사용자가 `PowerController` 설정 탭의 연결 승인 카드에서 4자리 SAS를 대조 후 **[승인]** 클릭(`approve_pairing`) → TCP `9990` `pairing_op="pair_confirm"`으로 ECDH 공유 비밀키(`computeEcdhP256SharedSecretHex`, 곡선 유효성·무한원점 검증 포함)로부터 파생된 래핑 키(`derivePairingWrapKey`)로 암호화된 `site_secret`과 `proof_hmac`을 수신·저장.
    4. **[연결 해제]**(`disconnect_pairing`) 또는 관리자 시크릿 변경(`set_site_secret`) 시 로컬 `site_secret`을 새 CSPRNG 값으로 즉시 회전(`rotateSiteSecret`)하고 `disconnectAllSessions()`로 모든 활성 TCP `9989` 세션을 즉시 종료합니다.

---

## 3. Commercial v3.0 암호화, 서명, 리플레이 방어 & 라이선스 규약

### 3.1 `EnvelopeV3` 와이어 포맷 (`crypto_v3.hpp` / `protocolV3.ts`)
모든 TCP `9988` 및 UDP `9985`/`9986` JSON 프레임은 아래 7개 최상위 필드를 가진 `EnvelopeV3` 객체여야 합니다:

```json
{
  "proto_ver": "3.0",
  "msg_id": "a1b2c3d4e5f60718293a4b5c6d7e8f90",
  "timestamp": 1796100000,
  "sender_hwid": "PC30-1A2B-3C4D-5E6F",
  "target_ip": "192.168.10.105",
  "cipher_payload": "<Base64([16B Salt][32B HMAC-SHA256][XOR Ciphertext])>",
  "hmac": "<64-char lowercase hex HMAC-SHA256>"
}
```

### 3.2 Authenticated Seal (`sealPayload` / `unsealPayload`) 바이너리 구조
1. **16바이트 랜덤 솔트(`salt`)** 생성 (Windows `BCryptGenRandom` / POSIX `/dev/urandom` / WebCrypto `getRandomValues`).
2. **페이로드 무결성 태그(32바이트)**: `HMAC-SHA256(key = site_secret_utf8, data = plaintext_utf8)`.
3. **키스트림 파생 & XOR 암호화**: 32바이트 블록 카운터 $i = 1, 2, \dots$ (4바이트 **Little-Endian uint32**)마다:
   $$\text{KeyBlock}_i = \text{SHA256}(\text{site\_secret\_utf8} \parallel \text{salt}_{16\text{B}} \parallel \text{LE32}(i))$$
   $$\text{Ciphertext} = \text{Plaintext} \oplus (\text{KeyBlock}_1 \parallel \text{KeyBlock}_2 \parallel \dots)$$
4. **직렬화**: `Base64(salt[16] || inner_hmac[32] || ciphertext[N])` → `cipher_payload`.
5. **검증 순서**: `unsealPayload`는 반드시 `constantTimeEquals`로 `inner_hmac`이 일치할 때만 복호문 `plaintext`를 반환합니다.

### 3.3 `CanonicalSigningString` & 외곽 HMAC-SHA256 서명
* **직렬화 문자열(C++ `CryptoV3::canonicalSigningString` & TS `canonicalSigningString` 바이트 단위 일치)**:
  ```text
  msg_id=<msg_id>&proto_ver=3.0&sender_hwid=<sender_hwid>&target_ip=<target_ip>&timestamp=<utc_sec>&cipher_payload=<cipher_payload>
  ```
* **외곽 서명**: `hmac = HMAC-SHA256(key = site_secret_utf8, data = canonicalSigningString)` (소문자 64자리 Hex).
* **공유 시크릿 관리 (`site_secret`)**:
  * 하드코딩된 기본 시크릿을 사용하지 않으며, `POWERCONTROLLER_SITE_SECRET` 환경변수 미설정 시 **OS CSPRNG로 32바이트 시크릿을 자동 생성**해 영구 저장(`%LOCALAPPDATA%\<AppName>\site_secret.dat`, Express `.data/fleet_security_v3.json`)합니다.
  * 사내 일괄 운용 시에는 관리자 UI(`set_site_secret` / `POST /api/fleet/security`) 또는 환경변수로 동일한 사이트 시크릿을 배포하십시오.

### 3.4 `ReplayGuard` 검증 순서 (Strict Fail-Closed)
1. `proto_ver == "3.0"` 확인 → 불일치 시 **`UnsupportedProtocolVersion`** (v2.9.x 원천 차단).
2. `msg_id` (16~128자) 및 `hmac` (정확히 64자 Hex) 확인 → 누락/형식 불일치 시 **`MissingSignature`** / **`InvalidHmac`**.
3. `|now_utc - timestamp| <= 60` (초) 확인 → 초과 시 **`TimestampOutOfWindow`**.
4. 상수 시간 HMAC-SHA256 검증 → 불일치 시 **`InvalidHmac`**.
5. 논스 캐시(TTL `120s`, 최대 `8,192` 슬롯) 중복 확인 → 이미 기록된 `msg_id`면 **`ReplayDetected`**.
6. `unsealPayload(cipher_payload, site_secret)` 성공 시 `msg_id`를 논스 캐시에 기록하고 복호화된 내부 JSON 반환.

### 3.5 HWID 바인딩 상용 라이선스 (`PCR3` 포맷 · `LicenseEngine`)
* **HWID 생성(`deviceHwid()`)**: `PC30-XXXX-XXXX-XXXX` (Windows `MachineGuid` + 볼륨 시리얼 + 물리 MAC의 SHA-256 앞 6바이트 12자리 대문자 Hex).
* **라이선스 키 포맷**:
  `PCR3-<TRL|PRO|ENT>-<SEATS>-<YYYYMMDD|PERPETUAL>-<HWID_COMPACT|ANY>-<SIG24>`
  * `TIER`: `TRL` (Trial, **5대**), `PRO` (**50대**), `ENT` (Enterprise, **0 = 무제한**).
  * `HWID_COMPACT`: 대상 PC HWID에서 하이픈(`-`)을 제거한 16자 (`PC30XXXXXXXXXXXX`) 또는 범용 `"ANY"`.
  * `SIG24`: `HMAC-SHA256(COMMERCIAL_SIGNING_SECRET, "PCR3-<TRL|PRO|ENT>-<SEATS>-<YYYYMMDD|PERPETUAL>-<HWID_COMPACT|ANY>")` 앞 24자 대문자 Hex.
  * 서명 비밀키 공급: 환경변수 `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET` 또는 서버 런타임 CSPRNG 시크릿에서 파생(클라이언트 브라우저 번들에는 서명 비밀키를 절대 포함하지 않음).
  * 웹 시뮬레이터/대시보드 환경에서는 Express 백엔드 엔드포인트(`POST /api/license/verify`, `POST /api/license/demo-key`)가 검증·발급을 전담합니다.

---

## 4. 내부 평문 페이로드 & WebView2 JSON-RPC 브리지 규약

### 4.1 암호화된 `EnvelopeV3` 내부 JSON 페이로드 예시

#### A. 전원 / 규칙 / 상태 조회 요청 (`PowerNetworkScheduler.exe` → `PowerController.exe`)
```json
{
  "type": "command",
  "cmd": "shutdown",
  "rule_name": "방과후 일괄 종료",
  "time": "17:30",
  "grace_sec": 30
}
```
* 지원 `type`: `"command"` / `"power"` (즉시 실행), `"rule_alert"` (30초 자동 닫힘 알림창), `"add_rules"` / `"profile"` (규칙 동기화), `"rules_query"` (클라이언트 규칙 목록 조회), `"rules_sync"` (`op`: `replace`/`upsert`/`toggle`/`delete`), `"timer_control"` (`action`: `pause`/`resume`/`cancel`/`start`), `"clear_rules"` / `"clear"` (규칙 초기화), `"cancel_power"` (예약 취소), `"query_status"` / `"poll"` (상태 폴링).
* 지원 `cmd`: `"shutdown"`, `"reboot"` / `"restart"`, `"sleep"`, `"screenoff"`, `"lock"`, `"logout"`, `"alarm"`.

#### B. `PowerController.exe` → `PowerNetworkScheduler.exe` 상태 / ACK 응답
```json
{
  "id": "tcp",
  "ok": true,
  "proto_ver": "3.0",
  "hwid": "PC30-1A2B-3C4D-5E6F",
  "tier": "PRO",
  "max_seats": 50,
  "receiver_enabled": true,
  "timer_running": false,
  "timer_paused": false,
  "remaining_seconds": 0,
  "active_mode": "shutdown",
  "rules_count": 2,
  "native_dlls": 12,
  "blocked_replays": 0,
  "blocked_hmacs": 0
}
```

#### C. 오프라인 대기 명령 큐 (`pending_queue_v3.json` · `fleet_pending_queue_v3.json`)
* 전원 배치(`dispatch_fleet_batch` / `/api/fleet/dispatch`), 원격 규칙 동기화(`sync_device_rules` / `/api/fleet/rules/sync`), 타이머 제어(`control_device_timer` / `/api/fleet/timer-control`) 요청 시 대상 PC가 오프라인이면 TTL(`3600s` 또는 `1800s`) 기반 대기 큐에 영속 저장됩니다.
* 대상 PC가 TCP `9989` 세션 재연결 또는 UDP `9986` 비콘으로 온라인 복귀 시 `flushPendingQueueForHost()`가 자동 실행되어 누락 명령을 즉시 재전달합니다.

### 4.2 WebView2 양방향 JSON-RPC & `/ws/fleet` WebSocket 규약

| 메서드 (`method`) | 역할 | 요청 파라미터 | 응답 / 푸시 주요 필드 (`ok: true`) |
| :--- | :--- | :--- | :--- |
| `get_host_info` | 공용 | 없음 | `proto_ver`, `role`, `tcp_port`, `session_port`, `udp_beacon_port`, `udp_bypass_port`, `native_dll_count`, `blocked_replays`, `blocked_invalid_hmac` |
| `get_license_state` / `activate_license` / `reset_to_trial` | 공용 | `license_key` (활성화 시) | `hwid`, `tier`, `max_seats`, `expiry`, `valid`, `license_key`, `status` |
| `set_site_secret` / `get_site_secret_status` | 공용 | `site_secret` (변경 시) | `configured`, `secret_length`, SHA-256 `fingerprint` (평문 미노출) |
| `execute_local_power` / `cancel_local_power` | ClientAgent | `action`, `grace_sec`, `force` | `NativeHardwareSuite` 즉시 제어 또는 취소 |
| `get_pairing_state` / `approve_pairing` / `decline_pairing` / `disconnect_pairing` | ClientAgent | `req_id` (승인/거절 시) | `paired`, `same_pc_linked`, `session_connected`, `pending_request`, 4자리 `sas_code`, 연결 해제 시 시크릿 회전 |
| `sync_timer_state` / `query_host_status` / `sync_rules` / `clear_rules` / `set_receiver_enabled` | ClientAgent | 타이머·규칙·수신 잠금 상태 | TCP `9989` 세션·UDP `9986` 비콘 텔레메트리 동기화 및 원격 상태 반영 |
| `discover_lan_agents` / `send_pair_request` / `get_pairing_requests` | Scheduler | `timeout_ms` / `target_ip`, `port` | 발견 에이전트 목록(`agents`), P-256 `sas_code`, 페어링 세션 상태(`sessions`) |
| `query_device_rules` / `sync_device_rules` / `control_device_timer` | Scheduler | `ip`, `rules`, `op` / `ips_csv`, `action` | 클라이언트 규칙 조회/편집 반영, 오프라인 시 자동 대기 큐 등록(`queued: true`) |
| `get_pending_queue` / `cancel_pending_command` | Scheduler | `queue_id` (취소 시) | 오프라인 대기 큐 항목(`items`) 조회 및 취소 |
| `get_fleet_roster` / `upsert_fleet_host` / `dispatch_fleet_batch` / `dispatch_wol_batch` | Scheduler | 대상 IP/MAC/배치 옵션 | `hosts`, 쿼터 검증 후 24스레드 병렬 배치 및 다중 NIC 순차 WOL |
| `send_v3_command` / `simulate_replay_test` | 공용/검증 | `target_ip`, `action` / `scenario` | 단일 v3.0 명령 송신 및 `ReplayGuard` 방어 실증 |

* **실시간 푸시 채널**:
  * 네이티브 WebView2 호스트: `Win32WebView2Host::postEventToWebView()` → JS `subscribeCppHostEvents()` (`pairing_state`, `pairing_request`, `pairing_update`, `timer_control`, `rules_synced`, `pending_queue_update`, `fleet_update`, `device_rules`).
  * Express 웹 서버: **`GET /ws/fleet` RFC 6455 WebSocket 업그레이드** (Origin/Host CSWSH 검증 적용) → 동일 실시간 이벤트 브로드캐스트.

---

## 5. TypeScript / C++20 참조 구현 및 호환성 검증 체크리스트

### 5.1 TypeScript / Node.js v3.0 봉투 생성 및 검증 참조 코드 (`src/utils/protocolV3.ts` 기반)
웹 대시보드, Electron/WebView2 프론트엔드 또는 Node.js 외부 관제 도구는 `src/utils/protocolV3.ts`와 동일한 규칙으로 C++20 백엔드(`crypto_v3.cpp`)와 바이트 단위 100% 상호 운용됩니다:

```ts
import { buildEnvelopeV3, ReplayGuardV3 } from '../src/utils/protocolV3';

const secret = process.env.POWERCONTROLLER_SITE_SECRET;
if (!secret) {
  throw new Error('POWERCONTROLLER_SITE_SECRET must be provided or loaded from CSPRNG security store');
}
const guard = new ReplayGuardV3(); // ±60s skew, 120s TTL, 8192 nonce slots

// 1. 송신 봉투 생성 (proto_ver === '3.0' + Salt/Inner-HMAC/XOR Seal + Outer HMAC-SHA256)
const envelope = buildEnvelopeV3(
  JSON.stringify({ type: 'command', cmd: 'alarm', rule_name: 'Lab Check' }),
  secret,
  'PC30-1A2B-3C4D-5E6F',
  '192.168.10.105'
);

// 2. 수신 검증 및 복호화 (v2.9.x 거부 + ±60s + HMAC + 논스 캐시 + Unseal)
const verified = guard.verifyAndUnseal(envelope, secret);
if (!verified.ok) {
  throw new Error(`[Blocked ${verified.status}] ${verified.errorMessage}`);
}
```

### 5.2 호환성 검증 체크리스트 (Compliance Test Checklist)
외부 에이전트 또는 C++20/TypeScript 구현 변경 시 반드시 아래 9가지 게이트(`cpp/tests/cpp_v3_test.cpp`)를 모두 통과해야 합니다:

1. **암호 벡터 일치**: NIST SHA-256(`"abc"`), RFC 4231 HMAC-SHA256(`"Jefe"`), `[16B Salt][32B HMAC][Ciphertext]` 봉투 암복호화 및 C++ ↔ TypeScript 크로스 검증 통과.
2. **v2.9.x 다운그레이드 거부**: `proto_ver != "3.0"` 패킷 수신 시 `UnsupportedProtocolVersion`으로 즉시 거부.
3. **HMAC 서명 및 논스 리플레이 차단**: 서명 1비트 변조 시 `InvalidHmac`, 동일 `msg_id` 재전송 시 `ReplayDetected`, `±60s` 초과 시 `TimestampOutOfWindow` 반환.
4. **HWID 라이선스 쿼터 강제**: `TRIAL`(5대), `PRO`(50대), `ENTERPRISE`(무제한) 대수 초과 배치/WOL 요청 차단 및 타 기기 HWID/변조/만료 키 거부.
5. **실시간 TCP `9988` 양방향 v3.0 ACK**: 요청과 응답 모두 `EnvelopeV3`로 서명·검증.
6. **UDP `9985` 다중 호스트 격리 & `"auto"` 바인딩**: `"auto"` 모드에서 실제 NIC IPv4 및 루프백만 수락하고 타 PC 대상 패킷 폐기.
7. **WOL 102B 매직 패킷 & IP 유효성**: 잘못된 브로드캐스트 IP 거부 및 정확히 `102 bytes` 전송.
8. **UAC 안전 데이터 경로 격리**: `Program Files` 설치 환경에서도 `.lic`, `WebView2Cache`, `fleet_roster_v3.json`, `power_scheduler_rules.json`, `pending_queue_v3.json`이 `%LOCALAPPDATA%\PowerController\`에 정상 저장되는지 확인.
9. **P-256 ECDH · SAS 페어링 & TCP `9989` 상시 양방향 세션**: 임시 NIST P-256 키 교환 및 비곡선 점 거부, 양측 4자리 SAS 일치, 래핑 키 암복호화, `pairing_op` 스코프 제한(비봉인 일반 `cmd` 패킷 차단), TCP `9989` 장수명 `EnvelopeV3` 세션 양방향 푸시 검증.
