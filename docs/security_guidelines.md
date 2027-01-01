# PowerController 보안 가이드라인 및 운영 보안 지침 (Security Guidelines)

본 문서는 **PowerController** 및 **PowerNetworkScheduler**의 네트워크 통신 아키텍처, 인증 체계, 식별된 보안 위협 및 안전한 기업/개인 환경 운영을 위한 보안 강화 가이드라인을 제공합니다.

---

## 🛡️ 1. 네트워크 통신 및 보안 아키텍처 개요 (Commercial v3.6.3)

PowerController v3.6.3 제품군은 로컬 시스템 제어와 사내망 원격 통합 제어를 지원하기 위해 **Commercial Protocol v3.0 (`proto_ver: "3.0"`)** 기반의 암호화 포트 및 인증 계층을 사용합니다:

| 포트 번호 | 프로토콜 | 용도 및 기능 | v3.6.3 기본 보안 요구사항 |
| :--- | :--- | :--- | :--- |
| **TCP 9988** | TCP | `EnvelopeV3` 원격 스케줄 전송, 즉시 전원 제어, 제한된 `lan_discover` / `pair_request` 핸드셰이크, 양방향 서명 ACK | `proto_ver: "3.0"` + Canonical HMAC-SHA256 + `[16B Salt][32B HMAC][XOR Cipher]` 봉투 봉인 + `±300s` (`600s TTL`) / Nonce `ReplayGuard` (사전 페어링 평문은 `isAllowedPairingOp` 4종만 허용) |
| **TCP 9989** | TCP | 상시 양방향 실시간 세션 (타이머/규칙 푸시, 원격 타이머 제어, 대기 큐 플러시) | `EnvelopeV3` NDJSON 프레임 + `ReplayGuard` 필수 검증 + `session_auth` 검증 + 시크릿 회전 시 `disconnectAllSessions()` 즉시 종료 |
| **TCP 9990** | TCP | 전용 P-256 ECDH + 4자리 SAS `pair_confirm` 페어링 리스너 (`PowerNetworkScheduler`) | 클라이언트 `9988` 포트 충돌 없는 전용 페어링 수신 + `isAllowedPairingOp` 스코프 제한 + `proof_hmac` 검증 |
| **UDP 9985** | UDP | 방화벽 우회 역방향 채널 (TCP 연결 실패 시 자동 폴백) | `EnvelopeV3` 검증 + `"auto"` 다중 NIC IPv4 매칭(`isLocalTargetMatch`)으로 타 PC 오작동 차단 |
| **UDP 9986** | UDP | 클라이언트 생존 비콘 다중 NIC 브로드캐스트 & `lan_discover` 응답 | `EnvelopeV3` HMAC 서명 및 암호화 봉투 적용 (`lan_discover` 한정 허용, `"app_role":"client"` 식별) |
| **UDP 9 / 7** | UDP | 하드웨어 Wake-on-LAN (102B 매직 패킷, 다중 NIC 서브넷 전파) | 활성 `PCR3` 라이선스 좌석 수(`enforceSeatQuota`) 사전 검증 및 `inet_pton` 엄격 주소 검증 |
| **WS `/ws/fleet`** | WebSocket | Express 관제 대시보드 실시간 이벤트 허브 (RFC 6455) | `Origin`/`Host` 헤더 검증으로 Cross-Site WebSocket Hijacking(CSWSH) 차단 + Ping/Pong 제어 프레임 에코 |

---

## 🔍 2. 식별된 보안 취약점 및 개선 조치 내역

### 1) [보안 패치 완료] 공백 인자 토큰 덮어쓰기 방지 & `POWERCONTROLLER_MASTER_KEY` 상수시간 보호
* **취약점 분석**: 과거 레거시 토큰 핸들러에서 요청 토큰이 비어 있거나 시크릿 회전 시 운영자 인증 확인이 누락될 위험이 존재했습니다.
* **개선 조치**: 현재 Express `/api/fleet/security` 및 C++20 `set_site_secret` / `disconnect_pairing`은 기존 토큰과 다른 임의 덮어쓰기를 차단하며, 서버 환경변수 `POWERCONTROLLER_MASTER_KEY`가 설정된 경우 `constantTimeEquals` 상수시간 비교 통과 시에만 시크릿 회전을 허용합니다(`GET /api/fleet/security`의 `masterKeyRequired: true` 연동으로 웹·데스크톱 설정 모달에서 조건부 확인 키 입력 제공).

### 2) [보안 강화] 사전 명령어(`pre_command`) 실행에 대한 보안 감사 로깅 및 방어
* **위협 분석**: 스케줄에 시스템 배치 명령(`pre_command`)이 포함되어 전달될 경우 시스템에서 명령어가 실행될 수 있습니다.
* **개선 조치**:
  - 원격 네트워크를 통해 수신된 스케줄에 `pre_command`가 포함된 경우 보안 감사 경고 로그를 명시적으로 기록합니다.
  - 위험한 문자열 패턴 검증 및 비인가 네트워크 스케줄 등록 시 실행 권한을 엄격히 통제합니다.

### 3) [보안 패치 완료] 하드코딩 기본 마스터 복구 키 제거 및 환경변수/CSPRNG 전환
* **취약점 분석**: 과거 버전에서 소스 코드 내 고정 문자열을 비상 복구 키로 두던 패턴은 역공학 시 내부망 공격자에게 악용될 소지가 있었습니다.
* **개선 조치**:
  - 모든 소스 코드(`server.ts`, `server/fleetSecurityRoutes.ts`, `cpp/*`, `src/*`)에서 하드코딩된 기본 마스터 키와 미인증 데모 키 발급(`/api/license/demo-key`, `generate_demo_license`)을 완전히 제거했습니다(`v3.5.0`).
  - **환경변수 지정**: 서버 환경변수 `POWERCONTROLLER_MASTER_KEY`(시크릿 회전 보호), `POWERCONTROLLER_SITE_SECRET`(전사 사이트 시크릿), `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`(`PCR3` 서명 검증)을 통해 안전하게 주입합니다.
  - **런타임 저장**: 미지정 시 OS CSPRNG 시크릿 저장소(`.data/fleet_security_v3.json`, `%LOCALAPPDATA%\<AppName>\site_secret.dat`)가 독립 32바이트 시크릿을 생성합니다.

### 4) [암호학적 무결성] `ScheduleCrypto.dll` 기반 스케줄 데이터 위/변조 및 전원 공격 원천 차단
* **위협 분석**: LAN으로 전달되는 원격 예약 스케줄(`power_scheduler_rules.json`)의 내용이 공격자에 의해 악의적으로 조작되어 임의 시각에 시스템을 대량 종료시킬 위험 존재.
* **개선 조치**:
  - **HMAC-SHA256 디지털 서명 검증**: `ScheduleCrypto.dll` 및 `EnvelopeV3`가 관리자 마스터 키 기반 32바이트 HMAC 서명을 생성하여 데이터에 결합.
  - **주입 전 무결성 검증**: 타깃 PC에서 수신 시 서명이 일치하지 않거나 1비트라도 변조된 경우 즉시 거부(`InvalidHmac`)하고 보안 감사를 기록.
  - **Salt 결합 암호화 봉투**: 평문 노출을 방지하기 위해 16바이트 솔트와 키스트림 암호화가 결합된 Base64 보안 봉투 직렬화 적용.

### 5) [세션 및 하드웨어 보안] `SysPowerHook.dll` 기반 화면 잠금 감시 및 배터리 위험 수위 보호
* **위협 분석**: 사용자가 자리를 비우거나 화면을 잠갔을 때(`Win + L`) 비인가 접근 또는 정전/배터리 방전 시 작업 중인 데이터가 유실될 위험 존재.
* **개선 조치**:
  - **Windows 세션 알림 감시 (`WTSRegisterSessionNotification`)**: 화면 잠금 및 RDP 원격 접속 이벤트를 0.0% CPU 부하로 실시간 감지하여 자리 비움 보안 모니터링 수행.
  - **하드웨어 배터리 위험 수위(10% 이하) 감지**: AC 전원 분리 상태에서 배터리 잔량이 10% 이하로 떨어지면 즉각 안전 자동 전원 관리 알림 및 시스템 보호 조치 격발.

### 6) [v3.0.0+ Commercial] 구버전(v2.9.x) 평문/다운그레이드 차단 & `ReplayGuard` 이중 방어
* **위협 분석**: 공격자가 네트워크 스니핑으로 유효한 종료 패킷을 재전송(Replay Attack)하거나 구버전 `v2.9.2` 서명 면제 규격을 악용할 위험 존재.
* **개선 조치**:
  - `proto_ver == "3.0"` 이외 모든 패킷 즉시 거부(`UnsupportedProtocolVersion`).
  - **UTC `±300s` 타임스탬프 윈도우 (`v3.5.0` 오프라인 LAN NTP 편차 보정)** + **600초 TTL / 8,192슬롯 `msg_id` 논스 캐시**로 동일 패킷 재주입 100% 차단(`ReplayDetected`).
  - `[16B Salt][32B HMAC][Ciphertext]` 봉인 및 외곽 `CanonicalSigningString` HMAC-SHA256 상수시간(`constantTimeEquals`) 이중 검증 적용.

### 7) [v3.0.0 Commercial] HWID 바인딩 상용 라이선스(`PCR3`) & UAC 안전 경로 격리
* **위협 분석**: 미인가 대량 배치 제어 및 `Program Files` 설치 환경에서 일반 사용자 권한 실행 시 `.lic` / `WebView2Cache` 쓰기 거부(`E_ACCESSDENIED`) 위험.
* **개선 조치**:
  - Windows `MachineGuid` + 볼륨 시리얼 + 물리 MAC 기반 `PC30-...` HWID에 바인딩된 `PCR3` 라이선스로 Trial(5대) / Pro(50대) / Enterprise(무제한) 제어 쿼터를 백엔드(`NetV3Transport`)에서 직접 강제.
  - `Win32WebView2Host::writableDataPath()`로 `.lic`, `WebView2Cache`, 규칙/로스터 JSON을 `%LOCALAPPDATA%\PowerController\`에 안전 분리 저장.

### 8) [v3.5.0 ~ v3.6.3 감사] CSPRNG 시크릿 · 서버/네이티브 라이선스 검증 · LAN SSRF · RBAC & 페어링 하드닝
* **CSPRNG 런타임 시크릿 영구 저장**: `POWERCONTROLLER_SITE_SECRET` 환경변수가 지정되지 않은 경우, C++20(`loadOrCreateSiteSecret` -> `%LOCALAPPDATA%\<AppName>\site_secret.dat`)과 Express 서버(`.data/fleet_security_v3.json`)가 기동 시 OS 암호학적 난수 생성기(`BCryptGenRandom` / `node:crypto` `randomBytes`)로 32바이트 고유 시크릿을 자동 생성해 저장합니다. 하드코딩된 공용 토큰은 존재하지 않습니다.
* **상용 라이선스 서명/검증 범위 분리**: 클라이언트 브라우저 번들(`src/utils/licenseV3.ts`, `CommercialLicenseModal.tsx`)에 서명 비밀키를 절대 포함하지 않으며, 미인증 데모 키 발급(`/api/license/demo-key`)을 제거하고 C++20 `LicenseEngine` RPC 또는 Express `POST /api/license/verify`로만 검증합니다. (`PCR3` 검증은 배포 환경이 `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`을 공유할 때 유효하며, 개별 로컬 시크릿 PC에서는 외부 키가 거부됨을 UI에 명시)
* **LAN 전용 IPv4 SSRF 가드 (`isAllowedLanIpv4`)**: `server.ts`(`/api/fleet/poll`, `/api/fleet/dispatch`) 및 C++20 `NetV3Transport`는 사설 IPv4 대역(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT(`100.64.0.0/10`)와 루프백(`127.0.0.0/8`)만 허용하고, 클라우드 메타데이터(`169.254.0.0/16`), 공인 IP, 잘못된 문자열 요청은 HTTP `400` / 전송 거부로 즉시 차단합니다.
* **WebView2 RPC 신뢰 경계 및 HTML 이스케이프**: WebView2 프론트엔드의 RPC 페이로드에서 호스트가 보관 중인 비밀키를 덮어쓰는 신뢰되지 않은 파라미터 주입과 데드 RPC(`set_always_on_top`, `set_display_brightness`, `set_system_mute`, `simulate_replay_test`, `generate_demo_license`)를 제거하고 Win32 폴백 대화상자 출력 전 `htmlEscapeText()` 처리를 유지합니다.
* **[v3.6.3] `pair_confirm` 검증 · RBAC 세션 보호 · CSV 수식 인젝션 방어**: `server/lanPairingListener.ts`와 `cpp/apps/network_scheduler_main.cpp`는 `pair_confirm` 승인 시 `pending` 상태·만료 시각·클라이언트 HWID/공개키 일치를 검증합니다. `server/operatorAuth.ts`는 마지막 `admin` 강등을 차단하고 `upsertUser` 시 기존 세션을 즉시 무효화하며(본인 변경 시 자동 로그아웃), `server/auditLog.ts`는 CSV 내보내기 시 `=`, `+`, `-`, `@`, `\t`, `\r` 시작 셀을 이스케이프합니다. 조회 엔드포인트(`POST /api/fleet/rules`, `POST /api/fleet/poll`)도 `viewer` 권한을 요구하며, 계정 변경 감사 로그는 변경 전 호출자(`actor`)를 먼저 캡처합니다.

### 9) [v3.0.0 연결 고도화] ECDH P-256 + 4자리 SAS 승인 페어링 · pre-pairing 스코프 격리 · /ws/fleet CSWSH 방어
* **임시 NIST P-256 ECDH 키 교환 및 곡선 무결성 검증**: `generateEcdhP256KeyPair` / `computeEcdhP256SharedSecretHex`는 비압축 공개키 헤더(`0x04`)와 타원곡선 방정식 $y^2 \equiv x^3 - 3x + b \pmod p$·무한원점 여부를 수학적으로 검증하여 유효하지 않은 곡선 공격(Invalid Curve Attack)을 차단합니다.
* **4자리 SAS 검증 코드 및 사용자 승인 게이트**: 스케줄러와 클라이언트 양측은 송수신 공개키 및 HWID를 해시해 동일한 4자리 SAS 코드를 생성하며, 일반 사용자가 `PowerController` 설정 화면에서 직접 승인(`approve_pairing`)할 때만 `derivePairingWrapKey`로 암호화된 `site_secret`이 교환됩니다.
* **`isAllowedPairingOp` 엄격 사전 페어링 스코프 격리**: 페어링 전 평문 JSON은 오직 `"pairing_op"`(`lan_discover`, `pair_request`, `pair_confirm`, `pair_status`) 4종만 허용되며, `cipher_payload`나 임의 제어 키(`cmd`)가 포함된 비봉인 패킷은 `ReplayGuard` 이전 단계에서 즉시 거부되어 우회 경로가 존재하지 않습니다.
* **연결 해제 시 시크릿 자동 회전 (`disconnect_pairing`)**: 사용자가 클라이언트 설정에서 연결을 해제하면 즉시 로컬 `site_secret`을 새로운 OS CSPRNG 값으로 회전(`rotateSiteSecret`)시켜 기존 관리자의 원격 세션·명령 권한을 즉각 무효화합니다.
* **동일 PC 공유 앵커 경계 및 `/ws/fleet` CSWSH 방어**: 동일 Windows 호스트 자동 연동은 `%LOCALAPPDATA%\PowerControllerSuite\shared_local_secret.dat` 로컬 사용자 영역에만 국한되며, Express의 RFC 6455 `/ws/fleet` 업그레이드 핸들러는 `Origin`·`Host` 헤더를 사설 LAN/로컬호스트 화이트리스트로 검증해 브라우저 기반 Cross-Site WebSocket Hijacking(CSWSH)을 차단합니다.

---

## ⚙️ 3. 운영 환경별 보안 강화 실천 수칙

### 🏢 A. 사내망 / 엔터프라이즈 환경 운영 지침
1. **사내 전용 사이트 시크릿 및 라이선스 서명 키 관리**:
   - 최초 기동 시 자동 생성되는 OS CSPRNG 시크릿(`site_secret.dat`, `.data/fleet_security_v3.json`)을 사용하거나, 전사 통일 키가 필요한 경우 환경변수 `POWERCONTROLLER_SITE_SECRET` 및 `POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET`을 GPO/사내 보안 정책으로 배포하십시오.
   - 동일 PC에서는 `shared_local_secret.dat`로 자동 연동되며, 원격 PC는 관리자 **[LAN 자동 탐지]** ➔ 클라이언트 **[환경 설정]** 4자리 SAS 코드 승인으로 P-256 ECDH 페어링을 수행하는 것을 권장합니다.
2. **네트워크 세그먼트 분리 (VLAN/VPN)**:
   - 전원 관리 제어 패킷이 공용 Wi-Fi나 외부 인터넷 세그먼트에 노출되지 않도록 전용 관리망(Management VLAN) 또는 사내 사설 서브넷(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) 내에서만 전용 포트(**TCP `9988`/`9989`/`9990`**, **UDP `9985`/`9986`**)를 허용하십시오.
3. **일반 사용자 PC 원격 수신 옵션 및 페어링 해제 관리**:
   - 관리 대상이 아닌 PC 또는 민감한 연구/임원용 PC는 `PowerController` **[환경 설정]** 탭에서 **"원격 제어 연결 승인"**을 해제하거나 **[연결 해제]**를 실행해 `site_secret`을 즉시 회전시키고 인바운드 원격 제어를 차단하십시오.

### 🏠 B. 개인 / 소규모 환경 운영 지침
1. **공용 네트워크(카페, 공항 Wi-Fi 등) 사용 시**:
   - Windows 방화벽 설정을 "공용 네트워크"로 유지하여 포트 **TCP `9988`/`9989`/`9990`** 및 **UDP `9985`/`9986`**에 대한 비인가 외부 접속을 차단하십시오.
2. **미승인 LAN 연결 요청 차단**:
   - 자신이 요청하지 않은 4자리 SAS 페어링 승인 카드가 표시될 경우 즉시 **[거절]**을 선택하여 P-256 키 교환을 중단하십시오.

---

## 🚨 4. 비상 복구 및 페어링·시크릿 초기화 절차

관리자 또는 사용자가 페어링 신뢰를 회수하거나 `site_secret`을 재설정해야 하는 경우 아래 절차를 사용합니다:

1. **클라이언트 설정 화면에서 즉시 신뢰 폐기 (권장)**:
   - `PowerController.exe`의 **[환경 설정]** 탭에서 **[연결 해제]**를 클릭하면 `disconnect_pairing` RPC가 실행되어 로컬 `site_secret.dat`을 새로운 OS CSPRNG 시크릿으로 즉시 회전(`rotateSiteSecret`)하고 `disconnectAllSessions()`로 기존 스케줄러 세션을 즉시 종료합니다.
2. **관리자 타워 보안 서랍 및 재페어링**:
   - `PowerNetworkScheduler.exe` 보안 설정 패널(`set_site_secret` 또는 Express `/api/fleet/security`)에서 사내 공용 시크릿을 재구성(활성 TCP `9989` 세션 즉시 끊김 후 새 키로 재인증)하거나, **[LAN 자동 탐지]** 후 TCP `9990` 4자리 SAS 승인 페어링을 다시 진행하십시오.
3. **로컬 시크릿 파일 직접 초기화 (Windows 로컬 복구)**:
   - 클라이언트 PC의 `%LOCALAPPDATA%\PowerController\site_secret.dat` 및 `pairing_state_v3.json`을 삭제하고 앱을 재실행하면 새 CSPRNG 시크릿이 자동 생성됩니다.

---

## 📋 5. 정기 보안 점검 체크리스트

| 점검 항목 | 권장 주기 | 확인 방법 |
| :--- | :--- | :--- |
| **CSPRNG `site_secret` 및 마스터 키 관리** | 분기별 | `%LOCALAPPDATA%\<AppName>\site_secret.dat`, `.data/fleet_security_v3.json`, `POWERCONTROLLER_SITE_SECRET`, `POWERCONTROLLER_MASTER_KEY` 점검 |
| **페어링 신뢰 목록 및 SAS 상태** | 월별 | `PowerController` **[환경 설정]** 연결 상태 및 `PowerNetworkScheduler` 활성 세션 확인 |
| **원격 수신·연결 해제 적정성** | 반기별 | 관리 제외 PC의 원격 수신 비활성화 및 퇴사/이관 PC **[연결 해제]** 시크릿 회전 여부 |
| **Windows 방화벽 인바운드 규칙** | 시스템 변경 시 | 사내망 환경에 `TCP 9988`/`9989`/`9990`, `UDP 9985`/`9986` 허용 범위 및 프로필 적합성 확인 |
