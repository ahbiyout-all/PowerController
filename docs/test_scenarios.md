# PowerController v3.0 테스트 시나리오 및 단위 테스트 명세

본 문서는 **PowerController v3.0.1** 및 **PowerNetworkScheduler v3.0.1**의 TypeScript 프런트엔드 유틸리티, C++20 네이티브 코어, Python 런타임 스크립트를 검증하기 위한 단위 테스트 시나리오를 정의합니다. (현재 검증 기준: 단위 테스트 `36/36`, API 통합 검증 `5/5` 통과)

---

## 1. 테스트 매트릭스 요약

| 시나리오 ID | 대상 영역 | 테스트 파일 / 도구 | 주요 검증 항목 |
| :--- | :--- | :--- | :--- |
| **TS-01** | 상용 프로토콜 v3.0 암호화 & 역재생 방어 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | SHA-256, HMAC-SHA256 벡터, Seal/Unseal, v2.9.2 거부, ±60s 윈도우, Nonce 중복 차단 |
| **TS-02** | HWID 상용 라이선스 & 좌석 할당량 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | Trial(5석)/Pro(50석)/Enterprise(무제한), HWID 고정, 만료/변조 키 거부, 원격 검증 |
| **TS-03** | C++20 WebView2 JSON-RPC 브리지 | `tests/unit.test.ts` | 런타임 감지, 앱 역할 판별(`client`/`scheduler`), RPC 응답 매칭, 이벤트 리스너 격리 |
| **TS-04** | 다국어(i18n) & 스크립트 생성기 | `tests/unit.test.ts` | 로케일 감지/선호 저장, Python/Inno Setup 6 생성, 특수문자 정제, 12개 DLL 및 포트 규칙 |
| **TS-05** | 카운트다운 타이머, 마지막 10초 펄스 & 최종 경고 오버레이 | `tests/unit.test.ts` | `1~10초` 실행 상태 펄스·오버레이 표시 조건, 숨김/잠금/일시정지 차단, +1분/+5분 연장 클램핑, 시간 포맷 및 정시 롤오버 |
| **TS-06** | C++20 네이티브 호스트·소켓·업데이터·하드웨어 제어 | `cpp/tests/cpp_v3_test.cpp` | Loopback TCP 9988/9989 & UDP 9985/9986, ECDH P-256 + SAS, 업데이터 SHA-256/MZ, 트레이/하드웨어 RPC |
| **TS-07** | Python 데스크톱/스케줄러/브리지 문법 검증 | `python3 -m py_compile` | `main.py`, `network_scheduler.py`, `native_bridge.py`, `scripts/sync_version.py` 바이트코드 컴파일 |
| **TS-08** | Express REST API 통합 테스트 | `tests/api.test.ts` | 격리 임시 디렉터리에서 서버 기동, `/api/system-status`, `/api/fleet/security` 비밀키 은닉, `/api/license/*` 발급·검증, `/api/fleet/host` SSRF 차단 및 CRUD |
| **TS-09** | 서버 네트워크·SSRF·WOL 유틸리티 | `tests/unit.test.ts` | `server/networkUtils.ts` IPv4 검증, RFC1918/CGNAT/루프백 허용, 메타데이터·공인 IP 차단, 범위 확장, MAC 정규화, 문자열 정제, 포트 검증, 102바이트 WOL 매직 패킷 |
| **TS-10** | 서버 ECDH 페어링 암호화 & WebSocket 프레임 | `tests/unit.test.ts` | `server/pairingCrypto.ts` ECDH P-256 공유 비밀키 대칭성·비정상 키 거부·4자리 SAS 순서 독립성·랩 키 결정성, `server/wsFrame.ts` RFC 6455 소/중/대형 프레임 인코딩 |
| **TS-11** | Fleet 로스터·CSV·프로필·호스트 매핑 | `tests/unit.test.ts` | `src/utils/fleetRosterUtils.ts` RFC-4180 CSV 파싱/이스케이프, 잘못된 IP 행 필터링, 백엔드 호스트 매핑, 프로필 정합성, IP 정수 변환, 단축 타이머 포맷 |
| **TS-12** | 서버 저장소 가드·규칙 정규화·대기 큐 | `tests/unit.test.ts` | `server/fleetStoreHelpers.ts` 경로 탈출 차단, 원격 규칙 정제·64건 상한, TTL/만료 처리, SSRF 필터링 |
| **TS-13** | 서버 LAN 전송·병렬 풀·루프백 소켓 | `tests/unit.test.ts` | `server/lanTransport.ts` 인터페이스/HWID/브로드캐스트 탐색, `runPool` 순서/동시성 제한, 루프백 TCP 프로브·Raw JSON·v3.0 암호화 왕복 |
| **TS-14** | Fleet 페어링·큐·원격 규칙 정규화 | `tests/unit.test.ts` | `src/utils/fleetRosterUtils.ts` `normalizePairRequest`, `normalizeQueueItem`, `normalizeRemoteRule` 스네이크/카멜 호환 및 기본값 |
| **TS-15** | 서버 LAN 리스너·HWID DHCP 마이그레이션 | `tests/unit.test.ts` | `server/lanListeners.ts` DHCP IP 변경 시 로스터·규칙·큐 이관 및 TCP/UDP 리스너 생명주기 |
| **TS-16** | 서버 WebSocket 업그레이드·Fleet 라우터 | `tests/unit.test.ts` | `server/wsUpgrade.ts` CSWSH 403 차단·Ping/Pong 제어 프레임, `server/fleetRoutes.ts` SSRF 차단 및 대기 큐 응답 |
| **TS-17** | UX 공용 헬퍼 유틸리티 (`uxHelpers.ts`) | `tests/unit.test.ts` | 상대 시간 포맷, 정시 예약 오늘/내일 힌트, 파괴적 전원 판별, `once`/매일/요일/간격 규칙 다음 실행일·요약 계산, 설정 미저장 변경 감지 |

---

## 2. 세부 테스트 시나리오

### TS-01: Commercial Protocol v3.0 암호화 및 Anti-Replay 방어
- **TS-01-01 (표준 벡터 검증)**
  - **사전 조건**: 없음
  - **절차**: `sha256Hex('abc')`, `hmacSha256Hex('Jefe', 'what do ya want for nothing?')`, `constantTimeEquals` 호출
  - **기대 결과**: NIST SHA-256 및 RFC 4231 Test Case 2 출력과 바이트 단위로 일치해야 하며 대소문자 무시 상수 시간 비교가 정확히 동작해야 함.
- **TS-01-02 (Authenticated Seal / Unseal)**
  - **절차**: JSON 페이로드를 `sealPayloadV3`로 암호화한 뒤 동일 키/오류 키/손상 Base64로 `unsealPayloadV3` 호출
  - **기대 결과**: 정상 키에서만 평문 복원 성공, 오류 키·변조 문자열에서는 `null` 반환.
- **TS-01-03 (ReplayGuardV3 프로토콜 보안 정책)**
  - **절차**: 유효 Envelope 1차 검증 → 동일 Envelope 재전송 → `proto_ver: '2.9.2'` 패킷 → 서명 누락 패킷 → HMAC 1문자 변조 패킷 → 타임스탬프 `-61s` 초과 패킷 순차 검증
  - **기대 결과**: 정상 패킷만 `OK` 통과 후 동일 Nonce는 `REPLAY_DETECTED` 차단, v2.9.2는 `UNSUPPORTED_PROTOCOL_VERSION`, 서명 누락은 `MISSING_SIGNATURE`, HMAC 변조는 `INVALID_HMAC`, ±60초 초과는 `TIMESTAMP_OUT_OF_WINDOW` 반환.
- **TS-01-04 (교차 언어 공통 벡터 검증)**
  - **절차**: `tests/vectors/protocol_v3_vectors.json`을 TypeScript(`tests/unit.test.ts`), Express(`server/licenseVerifier.ts`), C++20(`cpp/tests/cpp_v3_test.cpp`)이 동시에 로드해 SHA-256, HMAC-SHA256, 봉인 페이로드, EnvelopeV3 HMAC, PCR3 라이선스 키 서명을 검증
  - **기대 결과**: 모든 런타임에서 바이트 단위로 동일한 결과 반환.

### TS-02: HWID 상용 라이선스 및 좌석 할당량 제어
- **TS-02-01 (티어별 좌석 제한)**
  - **절차**: `enforceSeatQuota`에 Trial(5석 한도), Pro(50석 한도), Enterprise(0=무제한), `valid: false` 상태별 좌석 수 전달
  - **기대 결과**: Trial은 5 허용/6 차단, Pro는 50 허용/51 차단, Enterprise는 1,000석 허용, 무효 라이선스는 1석도 차단.
- **TS-02-02 (HWID 및 라이선스 키 저장소 일관성)**
  - **절차**: `getOrCreateDeviceHwid` 2회 호출 및 `saveLicenseKey` / `getSavedLicenseKey` 저장·삭제
  - **기대 결과**: `PC30-XXXX-XXXX-XXXX` 형식 유지 및 동일 값 반환, 키 저장/초기화 정상 반영.
- **TS-02-03 (원격 라이선스 검증 및 데모 키 발급)**
  - **절차**: 공백 키 전달 및 `fetch` 모의 응답(`/api/license/verify`, `/api/license/demo-key`) 검증
  - **기대 결과**: 공백 키 즉시 거부, 유효 응답 시 Pro/Enterprise 메타데이터 정상 매핑.

### TS-03: WebView2 C++20 양방향 JSON-RPC 브리지
- **TS-03-01 (런타임 및 앱 역할 감지)**
  - **절차**: 브라우저 환경(`window.chrome.webview` 미존재)과 `?app=scheduler`, `powernetworkscheduler.local`, `powercontroller.local` 조건별 호출
  - **기대 결과**: 브라우저에서는 `false` 반환, URL 쿼리 및 가상 호스트에 따라 `'scheduler'` 또는 `'client'` 정확히 판별.
- **TS-03-02 (비동기 RPC 상관관계 및 이벤트 리스너 격리)**
  - **절차**: `invokeCppHostRpc('get_system_idle_ms')` 호출 중 모의 WebView2 응답 수신, 예외를 던지는 리스너와 정상 리스너 동시 등록
  - **기대 결과**: 요청 `id`와 일치하는 응답 객체 정상 resolve, 한 리스너의 예외가 다른 리스너(`remote_command`) 전달을 중단시키지 않음.

### TS-04: 다국어(i18n) 및 스크립트 생성기
- **TS-04-01 (언어 자동 감지 및 수동 선호 관리)**
  - **절차**: `saveLanguagePreference('ko')` → `getInitialLanguage()` → `clearLanguagePreference()` 순차 실행
  - **기대 결과**: 저장 시 `source: 'manual'`, 초기화 후 OS/브라우저 로케일 기반 `source: 'auto'` 복귀.
- **TS-04-02 (Python / Inno Setup 6 생성기)**
  - **절차**: `generatePythonScript`에 특수문자 포함 앱 이름(`PowerController!!`) 전달, `generateInnoSetupScript('en', ...)` 출력 검사
  - **기대 결과**: 앱 이름 특수문자 제거(`PowerController`), 언어 상수 일치, 12개 네이티브 DLL 및 방화벽 포트(9986/9988/9989/9990) 규칙 포함.

### TS-05: 카운트다운 타이머, 마지막 10초 펄스(Pulse) & 최종 경고 오버레이
- **TS-05-01 (마지막 10초 펄스 활성화 경계 조건)**
  - **절차**: `isFinalTenSecondsActive`에 `(running, 10)`, `(running, 1)`, `(running, 11)`, `(running, 0)`, `(paused, 5)`, `(idle, 5)`, `(complete, 5)`, `(true, 10, true)` 등 전달
  - **기대 결과**: 오직 실행 중(`running` / `isRunning=true && !isPaused`)이면서 남은 시간이 `1..10`초일 때만 `true` 반환, 그 외 모든 상태·경계값에서는 `false` 반환.
- **TS-05-02 (시간 포맷 및 정시 예약 롤오버 계산)**
  - **절차**: `formatCountdownTime(0 | 10 | 3665 | -25)` 및 `computeSecondsUntilClockTarget` 호출
  - **기대 결과**: `00:00:00`, `00:00:10`, `01:01:05`, 음수 `00:00:00` 클램핑, 당일 경과 시각은 익일로 +24시간 롤오버 계산.
- **TS-05-03 (전체화면 최종 경고 오버레이 표시 조건)**
  - **절차**: `shouldShowFinalWarningOverlay`에 `dismissed: true`, `isLocked: true`, `isPaused: true`, `running/paused` 경계값 전달
  - **기대 결과**: 숨김 처리·화면 잠금·일시정지·10초 초과·0초 이하에서는 항상 `false`, 활성 실행 중 1~10초일 때만 `true`.
- **TS-05-04 (카운트다운 연장/+1m/+5m 안전 클램핑)**
  - **절차**: `computeExtendedRemainingSeconds`에 정상 연장, 음수/NaN 델타, 최대 상한 초과값 전달
  - **기대 결과**: 음수·NaN은 무시하고 최대치(`maxSeconds`)를 초과하지 않도록 안전하게 클램핑.

### TS-08: Express REST API 통합 테스트 (`tests/api.test.ts`)
- **사전 조건**: `npm run build`로 `dist/server.cjs` 빌드 완료
- **절차**: 격리 임시 디렉터리와 동적 빈 포트에 `dist/server.cjs`를 기동하여 `/api/system-status`, `/api/fleet/security`, `/api/license/demo-key` → `/api/license/verify`, `/api/fleet/host`(SSRF 외부/메타데이터 IP 차단 + 사설 LAN CRUD) 호출
- **기대 결과**: 평문 시크릿 미노출, 짧은 시크릿·위변조 라이선스·외부 IP `400` 거부, 유효 라이선스 검증 및 LAN 호스트 등록/조회/삭제 성공.

### TS-06: C++20 네이티브 코어 통합 단위 테스트 (`cpp_v3_test.cpp`)
- **대상 스위트**:
  1. `testCryptoVectors`
  2. `testStrictProtocolV3AndAntiReplay`
  3. `testHwidLicensingAndQuotas`
  4. `testLoopbackTcpUdpTransportAndRpc` (SSRF LAN 경계, WOL 매직 패킷, Live TCP/UDP 루프백, RPC)
  5. `testSelfUpdaterAndUserConfirmation` (SemVer, URL 화이트리스트, 사용자 승인 게이트, PE MZ + SHA-256, Client/Scheduler 역할 격리)
  6. `testEcdhPairingAndPersistentSession` (P-256 ECDH, 4자리 SAS, 영속 세션 9989 양방향 통신)
  7. `testDeepAuditRegressions` (Depth-aware JSON 추출, `disconnectAllSessions`, 예약 취소)
  8. `testTrayStateAndHostControls` (`get_system_idle_ms`, `set_display_brightness`, `set_system_mute`, `set_sleep_prevention`, `preShutdownSync`)

### TS-07: Python 스크립트 문법 검증
- **절차**: `python3 -m py_compile main.py network_scheduler.py native_bridge.py installer.py schedule_share_builder.py ui_modern.py scripts/sync_version.py`
- **기대 결과**: 모든 스크립트가 구문 오류 없이 컴파일 성공.

### TS-09: 서버 네트워크·SSRF·WOL 매직 패킷 유틸리티 (`server/networkUtils.ts`)
- **TS-09-01 (IPv4 & SSRF 허용목록)**: RFC1918(`10/8`, `172.16/12`, `192.168/16`), CGNAT(`100.64/10`), 루프백(`127/8`)만 허용하고 공인 IP(`8.8.8.8`), 클라우드 메타데이터(`169.254.169.254`), `0.0.0.0`, 멀티캐스트(`224.0.0.1`), 인접 대역 차단 확인.
- **TS-09-02 (IPv4 범위 확장)**: 정상 범위·`maxHosts` 제한·역전 범위·비-LAN 범위 차단 확인.
- **TS-09-03 (MAC 정규화·텍스트 정제·포트 검증)**: 다양한 구분자(`-`, `.`) MAC 표준화, 제어문자 제거 및 길이 절단, `1..65535` 포트 범위 및 폴백 확인.
- **TS-09-04 (WOL 매직 패킷)**: `0xFF` 6바이트 + 6바이트 MAC 16회 반복(총 102바이트) 및 잘못된 MAC 거부 확인.

### TS-10: 서버 ECDH P-256 페어링 암호화 & RFC 6455 WebSocket 프레임 (`server/pairingCrypto.ts`, `server/wsFrame.ts`)
- **TS-10-01 (ECDH P-256 / SAS / Wrap Key)**: 두 키쌍의 공유 비밀키 대칭성, 비압축(`04`) 형식 외 잘못된 공개키 거부, 공개키 순서 및 대소문자 독립적 4자리 SAS 코드, 결정적 SHA-256 랩 키 검증.
- **TS-10-02 (RFC 6455 텍스트 프레임)**: 126바이트 미만(2바이트 헤더), 126~65535바이트(4바이트 헤더), 65536바이트 이상(10바이트 확장 헤더) 정확성 검증.

### TS-11: Fleet 로스터·CSV·프로필·호스트 매핑 (`src/utils/fleetRosterUtils.ts`)
- **TS-11-01 (RFC-4180 CSV 파싱 및 이스케이프)**: 따옴표·쉼표·줄바꿈 이스케이프, UTF-8 BOM 제거, 잘못된 IP 행 제외, MAC 정규화 확인.
- **TS-11-02 (백엔드 매핑·프로필·타이머 포맷)**: `mapBackendHost` 스네이크/카멜 필드 매핑, `LAB_SCHEDULE_PROFILES` 규칙 개수 정합성, `ipToInt` 예외 처리, `formatTimerShort` 포맷 확인.

### TS-12: 서버 저장소 경로 가드·원격 규칙·대기 큐 (`server/fleetStoreHelpers.ts`)
- **TS-12-01 (경로 탈출 차단)**: `DATA_DIR` 외부 및 접두사 위장 경로 접근 시 예외 발생 확인.
- **TS-12-02 (원격 규칙 정규화)**: 제어문자 제거, 필드명 호환 매핑, 최대 64건 상한 확인.
- **TS-12-03 (대기 큐 생명주기)**: 전원/제어(30분) 및 프로필(7일) TTL, 비-LAN IP 차단, 만료 전이 및 카운트 집계 확인.

### TS-13: 서버 LAN 전송·병렬 풀·루프백 소켓 (`server/lanTransport.ts`)
- **TS-13-01 (인터페이스·HWID·브로드캐스트)**: 유효 IPv4 인터페이스, 결정적 `PC30-XXXX-XXXX-XXXX` HWID, `255.255.255.255` 포함 브로드캐스트 목록 반환 확인.
- **TS-13-02 (`runPool` 동시성 제어)**: 빈 배열 처리, 결과 순서 보존, 최대 동시 실행 수 상한 준수 확인.
- **TS-13-03 (루프백 TCP/v3.0 왕복)**: 임시 로컬 서버를 대상으로 `probeTcpPort`, `sendRawTcpJson`, `sendTcpCommandV3` 암호화/서명 ACK 왕복 검증.

### TS-14: Fleet 페어링·큐·원격 규칙 정규화 (`src/utils/fleetRosterUtils.ts`)
- **TS-14-01 (스네이크/카멜 호환 및 기본값)**: `normalizePairRequest`, `normalizeQueueItem`, `normalizeRemoteRule`의 필드 매핑, 기본 포트/상태/규칙 ID/불리언 폴백 검증.

### TS-15: 서버 LAN 리스너·HWID DHCP 마이그레이션 (`server/lanListeners.ts`)
- **TS-15-01 (HWID 기반 로스터/규칙/큐 이관 및 리스너 생명주기)**: DHCP IP 변경 시 로스터·캐시된 규칙·대기 큐 IP의 원자적 이관, 루프백 차단, 임시 포트를 이용한 `createLanListeners` 기동·상태 보고·종료 확인.

### TS-16: 서버 WebSocket 업그레이드 & Fleet 라우터 (`server/wsUpgrade.ts`, `server/fleetRoutes.ts`)
- **TS-16-01 (CSWSH 방어·RFC 6455 제어 프레임·라우터 검증)**: 교차 출처 WebSocket 업그레이드 `403` 거부, 동일 출처 `101` 전환 후 마스크된 Ping→Pong 제어 프레임 응답, `/api/fleet/dispatch`의 비-LAN SSRF IP 차단(`400`) 및 `/api/fleet/queue` 정상 응답 검증.

### TS-17: UX 공용 헬퍼 유틸리티 (`src/utils/uxHelpers.ts`)
- **TS-17-01 (상대 시간 포맷 & 정시 예약 오늘/내일 힌트)**: `formatRelativeDuration` 및 `getScheduleTargetHint`가 당일 미도래 시각(`Today`)과 경과 시각(`Tomorrow`)을 한국어/영어에서 정확히 구분하는지 검증.
- **TS-17-02 (파괴적 전원 동작 판별)**: `isDestructivePowerAction`이 `shutdown`/`restart`/`reboot`/`logout`/`sleep`을 `true`로, `screen`/`alarm`/`lock` 등 비파괴적 모드를 `false`로 판별하는지 검증.
- **TS-17-03 (일회성 날짜·다음 실행일·규칙 요약 계산)**: `getTodayIsoLocal`, `computeRuleNextDate`, `summarizeScheduleRules`가 `once`/`daily`/`weekly`/`interval` 규칙의 활성 개수와 가장 빠른 다음 실행 규칙을 정확히 계산하는지 검증.
- **TS-17-04 (웹 설정 미저장 변경 감지)**: `isWebSettingsDirty`가 기준선 대비 변경 없음(`false`)과 드래프트 필드 변경(`true`)을 정확히 감지하는지 검증.

---

## 3. 테스트 실행 방법

```bash
# 1) TypeScript 단위 테스트 (Node.js + tsx)
npm test

# 2) TypeScript 타입 검사 & 프로덕션 빌드 검증
npm run lint
npm run build

# 3) Express REST API 통합 테스트 (빌드 후 실행)
npm run test:api

# 4) C++20 네이티브 코어 단위 테스트 (GCC / G++)
npm run test:cpp

# 5) Python 문법 검증
python3 -m py_compile main.py network_scheduler.py native_bridge.py installer.py schedule_share_builder.py ui_modern.py scripts/sync_version.py
```
