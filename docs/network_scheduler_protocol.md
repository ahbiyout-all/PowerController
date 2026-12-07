# PowerController ↔ PowerNetworkScheduler 네트워크 연결 및 프로토콜 명세서 (AI-Ready Specification v3.0.0 Commercial)

> **목적 (Purpose)**
> 본 문서는 상용 C++20 **PowerController(`PowerController.exe` 수신 에이전트)**, **PowerNetworkScheduler(`PowerNetworkScheduler.exe` 관제 타워)**, 그리고 **Win32+WebView2 / 웹 시뮬레이터 브리지(`cppWebViewBridge.ts` & `HostControlBridge`)** 간의 **Commercial Protocol v3.0 (`proto_ver: "3.0"`)** 암호화 통신 규약, 리플레이 방어, HWID 라이선스 쿼터, 와이어 프레이밍(Wire Framing) 및 페이로드 스키마를 정의합니다.
> 외부 AI 코딩 에이전트 또는 개발자가 원본 소스코드를 열람하지 않고도 **100% 호환되는 v3.0 클라이언트·컨트롤러·모니터링 앱을 즉시 구현**할 수 있도록 모든 상수, 포트, 암호화 바이트 레이아웃, 검증 규칙을 명시합니다.

> **v3.0.0 Commercial Breaking Change Notice**:
> - **`proto_ver: "3.0"` 필수 강제**: 구버전 `v2.9.x` 평문/레거시 서명 패킷은 `ReplayGuard`에서 즉시 거부(`UnsupportedProtocolVersion`)됩니다.
> - **Mandatory HMAC-SHA256 + Authenticated Seal**: 모든 TCP `9988`, UDP `9986`, UDP `9985` 페이로드는 `[16B Salt][32B HMAC][Keystream Ciphertext]`(Base64)로 봉인되며 `CanonicalSigningString`에 대한 64자리 HMAC-SHA256 서명이 필수입니다.
> - **Anti-Replay Guard**: `±60s` UTC 타임스탬프 윈도우 검증 및 `120s` TTL / `8192`-슬롯 `msg_id` 논스 캐시로 중복 재전송을 100% 차단합니다.
> - **HWID Seat Quota**: 스케줄러 병렬 배치 디스패처 및 순차 WOL은 활성 `PCR3` 라이선스(`TRIAL` 5대, `PRO` 50대, `ENTERPRISE` 무제한) 대수를 초과하는 전송을 사전 차단합니다.

---

## 1. 시스템 구성 요소 및 포트 매트릭스 (Topology & Ports)

| 컴포넌트 | 역할 (Role) | 바인딩/송신 포트 | 설명 |
| :--- | :--- | :--- | :--- |
| **`PowerController.exe`** (`cpp/apps/power_controller_main.cpp`) | C++20 수신 에이전트 + WebView2 UI 호스트 | **TCP `9988`** (Inbound `0.0.0.0`)<br>**UDP `9985`** (Inbound Bypass Listener)<br>**UDP `9986`** (Outbound 2.0s Signed Beacon) | `EnvelopeV3` 복호화·서명·리플레이 검증 후 12대 네이티브 DLL 연동 실행, 30초 자동 닫힘 규칙 모달, `%LOCALAPPDATA%\PowerController\` 데이터 및 CSPRNG `site_secret.dat` 격리 저장 |
| **`PowerNetworkScheduler.exe`** (`cpp/apps/network_scheduler_main.cpp`) | C++20 관제 타워 + WebView2 UI 호스트 | **TCP `9988`** (Outbound `connect` 1.5s)<br>**UDP `9986`** (Inbound Signed Beacon Hub)<br>**UDP `9985`** (Outbound Unicast/Broadcast)<br>**UDP `9`, `7`** (Outbound Staggered WOL) | 최대 24스레드 병렬 배치 디스패처(`dispatchBatchV3`), `PCR3` 좌석 수(5/50/무제한) 사전 강제, LAN IPv4 SSRF 가드(`isAllowedLanIpv4`), TCP 실패 시 UDP `9985` 자동 폴백, 100~1000ms 순차 WOL |
| **WebView2 Hybrid & Express Bridge** (`cppWebViewBridge.ts` · `Win32WebView2Host` · `server.ts`) | UI ↔ C++20 / Node API 양방향 브리지 | `window.chrome.webview.postMessage` / `/api/fleet/*` · `/api/license/*` | React UI와 네이티브/서버 엔진 간 라이선스 검증·발급, ReplayGuard 검증, 실제 원격 폴링/배치/WOL, CSPRNG 시크릿 동기화 수행 |

### 1.1 통신 채널 우선순위 및 시퀀스 다이어그램

```text
[PowerNetworkScheduler.exe (Admin PC)]              [PowerController.exe (Target PC)]
       |                                                    |
       | <--- UDP 9986 (Every 2.0s: Signed EnvelopeV3) ---- |  1) 2.0s 서명/암호화 비콘 송출
       |      (payload: type=beacon, hwid, tier, port)      |     (방화벽 SPI 상태 유지)
       |                                                    |
       | ==== Primary Path: Direct TCP 9988 ==============  |
       | ---- TCP Connect (timeout 1.5s / IO 2.5s) -------> |  2) EnvelopeV3 수신 (최대 65,536B)
       | ---- EnvelopeV3 UTF-8 JSON ----------------------> |     ReplayGuard 검증 & 언실
       | <--- Signed EnvelopeV3 ACK JSON ------------------ |     응답 ACK도 v3.0 봉투로 서명
       |                                                    |
       | ==== Fallback Path: UDP 9985 Firewall Bypass ====  |  (TCP 연결 자체 실패 시에만)
       | ---- EnvelopeV3 UDP Unicast (ip:9985) -----------> |  3) isLocalTargetMatch(target_ip)
       | ---- EnvelopeV3 UDP Broadcast (255.255.255.255) -> |     ("auto": 호스트 인터페이스 IPv4 동적 매칭)
       |                                                    |
       | ==== Wake-on-LAN Path: UDP 9 & UDP 7 ============  |
       | ---- 102-byte Magic Packet (0xFF*6 + MAC*16) ----> |  4) NIC 하드웨어 기상 (Seat Quota 검증)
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
* **순차 기상(Staggered WOL)**: `dispatch_wol_batch` 호출 시 먼저 `LicenseEngine::enforceSeatQuota(macs.size())`를 통과해야 하며, PC 간 `100ms ~ 1000ms` (기본 `200ms`) 간격으로 송출합니다.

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
* 지원 `type`: `"command"` / `"power"` (즉시 실행), `"rule_alert"` (30초 자동 닫힘 알림창), `"add_rules"` / `"profile"` (규칙 동기화), `"clear_rules"` / `"clear"` (규칙 초기화), `"cancel_power"` (예약 취소), `"query_status"` / `"poll"` (상태 폴링).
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
  "remaining_seconds": 0,
  "active_mode": "shutdown",
  "rules_count": 2,
  "native_dlls": 4,
  "blocked_replays": 0,
  "blocked_hmacs": 0
}
```

### 4.2 WebView2 양방향 JSON-RPC 메서드 (`window.chrome.webview.postMessage`)

| 메서드 (`method`) | 요청 파라미터 | 응답 주요 필드 (`ok: true`) |
| :--- | :--- | :--- |
| `get_host_info` | 없음 | `proto_ver`, `role`, `tcp_port`, `udp_beacon_port`, `udp_bypass_port`, `native_dll_count`, `blocked_replays`, `blocked_invalid_hmac` |
| `get_license_state` | 없음 | `hwid`, `tier`, `max_seats`, `expiry`, `valid`, `license_key`, `status` |
| `activate_license` | `license_key` | 검증 후 `.lic` 파일 영구 저장 및 최신 `tier`/`max_seats` 반환 |
| `reset_to_trial` | 없음 | `.lic` 파일 초기화 후 `tier: "TRIAL"`, `max_seats: 5` 복귀 |
| `set_site_secret` | `site_secret` | 런타임 HMAC 공유 비밀키 실시간 교체 |
| `execute_local_power` | `action`, `grace_sec`, `force` | `NativeHardwareSuite`를 통한 즉시 로컬 전원 제어 |
| `cancel_local_power` | 없음 | 예약 전원 작업 취소 |
| `send_v3_command` | `target_ip`, `port`, `action`, `kind`, `rule_name` | 단일 PC에 TCP 9988 `EnvelopeV3` 송신(실패 시 UDP 9985 폴백) |
| `simulate_replay_test` | `scenario` (`replay` \| `downgrade_v2` \| `bad_hmac`) | C++ `ReplayGuard`에서 공격 패킷 실제 검증 후 차단 사유 및 누적 카운터 반환 |
| `get_fleet_roster` | 없음 (`Scheduler`) | `fleet_roster_v3.json` 기반 등록/탐지 PC 배열 `hosts` 반환 |
| `upsert_fleet_host` | `ip`, `port`, `mac`, `hostname` (`Scheduler`) | 로스터 추가/수정 및 파일 저장 |
| `dispatch_fleet_batch` | `targets_csv`, `cmd`, `kind`, `rule_name` (`Scheduler`) | 라이선스 쿼터 검증 후 24스레드 병렬 `EnvelopeV3` 송출 |
| `dispatch_wol_batch` | `macs_csv`, `step_ms` (`Scheduler`) | 라이선스 쿼터 검증 후 `step_ms` 간격 순차 102B WOL 송출 |
| `query_host_status` / `sync_rules` / `clear_rules` / `set_receiver_enabled` | 역할별 (`ClientAgent`) | 에이전트 로컬 상태/규칙/TCP 수신 잠금 조회 및 변경 |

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
외부 에이전트 또는 C++20/TypeScript 구현 변경 시 반드시 아래 8가지 게이트(`cpp/tests/cpp_v3_test.cpp`)를 모두 통과해야 합니다:

1. **암호 벡터 일치**: NIST SHA-256(`"abc"`), RFC 4231 HMAC-SHA256(`"Jefe"`), `[16B Salt][32B HMAC][Ciphertext]` 봉투 암복호화 및 C++ ↔ TypeScript 크로스 검증 통과.
2. **v2.9.x 다운그레이드 거부**: `proto_ver != "3.0"` 패킷 수신 시 `UnsupportedProtocolVersion`으로 즉시 거부.
3. **HMAC 서명 및 논스 리플레이 차단**: 서명 1비트 변조 시 `InvalidHmac`, 동일 `msg_id` 재전송 시 `ReplayDetected`, `±60s` 초과 시 `TimestampOutOfWindow` 반환.
4. **HWID 라이선스 쿼터 강제**: `TRIAL`(5대), `PRO`(50대), `ENTERPRISE`(무제한) 대수 초과 배치/WOL 요청 차단 및 타 기기 HWID/변조/만료 키 거부.
5. **실시간 TCP `9988` 양방향 v3.0 ACK**: 요청과 응답 모두 `EnvelopeV3`로 서명·검증.
6. **UDP `9985` 다중 호스트 격리 & `"auto"` 바인딩**: `"auto"` 모드에서 실제 NIC IPv4 및 루프백만 수락하고 타 PC 대상 패킷 폐기.
7. **WOL 102B 매직 패킷 & IP 유효성**: 잘못된 브로드캐스트 IP 거부 및 정확히 `102 bytes` 전송.
8. **UAC 안전 데이터 경로 격리**: `Program Files` 설치 환경에서도 `.lic`, `WebView2Cache`, `fleet_roster_v3.json`, `power_scheduler_rules.json`이 `%LOCALAPPDATA%\PowerController\`에 정상 저장되는지 확인.
