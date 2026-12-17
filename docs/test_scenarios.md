# PowerController v3.0 테스트 시나리오 및 단위 테스트 명세

본 문서는 **PowerController v3.0.0** 및 **PowerNetworkScheduler v3.0.0**의 TypeScript 프런트엔드 유틸리티, C++20 네이티브 코어, Python 런타임 스크립트를 검증하기 위한 단위 테스트 시나리오를 정의합니다.

---

## 1. 테스트 매트릭스 요약

| 시나리오 ID | 대상 영역 | 테스트 파일 / 도구 | 주요 검증 항목 |
| :--- | :--- | :--- | :--- |
| **TS-01** | 상용 프로토콜 v3.0 암호화 & 역재생 방어 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | SHA-256, HMAC-SHA256 벡터, Seal/Unseal, v2.9.2 거부, ±60s 윈도우, Nonce 중복 차단 |
| **TS-02** | HWID 상용 라이선스 & 좌석 할당량 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | Trial(5석)/Pro(50석)/Enterprise(무제한), HWID 고정, 만료/변조 키 거부, 원격 검증 |
| **TS-03** | C++20 WebView2 JSON-RPC 브리지 | `tests/unit.test.ts` | 런타임 감지, 앱 역할 판별(`client`/`scheduler`), RPC 응답 매칭, 이벤트 리스너 격리 |
| **TS-04** | 다국어(i18n) & 스크립트 생성기 | `tests/unit.test.ts` | 로케일 감지/선호 저장, Python/Inno Setup 6 생성, 특수문자 정제, 12개 DLL 및 포트 규칙 |
| **TS-05** | 카운트다운 타이머 & 마지막 10초 펄스 | `tests/unit.test.ts` | `1~10초` 실행 상태 펄스 활성화, 일시정지/대기/0초/11초 비활성화, 시간 포맷 및 정시 롤오버 |
| **TS-06** | C++20 네이티브 호스트·소켓·업데이터·하드웨어 제어 | `cpp/tests/cpp_v3_test.cpp` | Loopback TCP 9988/9989 & UDP 9985/9986, ECDH P-256 + SAS, 업데이터 SHA-256/MZ, 트레이/하드웨어 RPC |
| **TS-07** | Python 데스크톱/스케줄러/브리지 문법 검증 | `python3 -m py_compile` | `main.py`, `network_scheduler.py`, `native_bridge.py`, `scripts/sync_version.py` 바이트코드 컴파일 |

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

### TS-05: 카운트다운 타이머 & 마지막 10초 펄스(Pulse) 로직
- **TS-05-01 (마지막 10초 펄스 활성화 경계 조건)**
  - **절차**: `isFinalTenSecondsActive`에 `(running, 10)`, `(running, 1)`, `(running, 11)`, `(running, 0)`, `(paused, 5)`, `(idle, 5)`, `(complete, 5)`, `(true, 10, true)` 등 전달
  - **기대 결과**: 오직 실행 중(`running` / `isRunning=true && !isPaused`)이면서 남은 시간이 `1..10`초일 때만 `true` 반환, 그 외 모든 상태·경계값에서는 `false` 반환.
- **TS-05-02 (시간 포맷 및 정시 예약 롤오버 계산)**
  - **절차**: `formatCountdownTime(0 | 10 | 3665 | -25)` 및 `computeSecondsUntilClockTarget` 호출
  - **기대 결과**: `00:00:00`, `00:00:10`, `01:01:05`, 음수 `00:00:00` 클램핑, 당일 경과 시각은 익일로 +24시간 롤오버 계산.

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

---

## 3. 테스트 실행 방법

```bash
# 1) TypeScript 단위 테스트 (Node.js + tsx)
npm test

# 2) TypeScript 타입 검사 & 프로덕션 빌드 검증
npm run lint
npm run build

# 3) C++20 네이티브 코어 단위 테스트 (GCC / G++)
npm run test:cpp

# 4) Python 문법 검증
python3 -m py_compile main.py network_scheduler.py native_bridge.py installer.py schedule_share_builder.py ui_modern.py scripts/sync_version.py
```
