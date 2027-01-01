# PowerController v3.6.3 테스트 시나리오 및 단위 테스트 명세

본 문서는 **PowerController v3.6.3** 및 **PowerNetworkScheduler v3.6.3**의 TypeScript 프런트엔드 유틸리티, C++20 네이티브 코어, 패키징·SSOT Python 유틸리티를 검증하기 위한 단위 테스트 시나리오를 정의합니다. (현재 검증 기준: 단위 테스트 `122/122` — `unit.test.ts` `110/110` · `backupHelpers.test.ts` `12/12`, API 통합 검증 `8/8`, C++20 스위트 `13/13` 전 항목 통과)

---

## 1. 테스트 매트릭스 요약

| 시나리오 ID | 대상 영역 | 테스트 파일 / 도구 | 주요 검증 항목 |
| :--- | :--- | :--- | :--- |
| **TS-01** | 상용 프로토콜 v3.0 암호화 & 역재생 방어 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | SHA-256, HMAC-SHA256 벡터, Seal/Unseal, v2.9.2 거부, ±300s/600s TTL 윈도우, Nonce 중복 차단 |
| **TS-02** | HWID 상용 라이선스 & 좌석 할당량 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | Trial(5석)/Pro(50석)/Enterprise(무제한), HWID 고정, 만료/변조 키 거부, 원격 검증 |
| **TS-03** | C++20 WebView2 JSON-RPC 브리지 | `tests/unit.test.ts` | 런타임 감지, 앱 역할 판별(`client`/`scheduler`), RPC 응답 매칭, 이벤트 리스너 격리 |
| **TS-04** | 다국어(i18n) 로케일 감지 & 선호 저장 | `tests/unit.test.ts` | 브라우저/OS 로케일 감지, 수동 언어 저장(`saveLanguagePreference`) 및 자동 복귀(`clearLanguagePreference`) |
| **TS-05** | 카운트다운 타이머, 마지막 10초 펄스 & 최종 경고 오버레이 | `tests/unit.test.ts` | `1~10초` 실행 상태 펄스·오버레이 표시 조건, 숨김/잠금/일시정지 차단, +1분/+5분 연장 클램핑, 시간 포맷 및 정시 롤오버 |
| **TS-06** | C++20 네이티브 호스트·소켓·업데이터·하드웨어 제어 | `cpp/tests/cpp_v3_test.cpp` | Loopback TCP 9988/9989 & UDP 9985/9986, ECDH P-256 + SAS, 업데이터 SHA-256/MZ, 트레이/하드웨어 RPC (제거된 데드 RPC 거부 포함) |
| **TS-07** | 패키징/SSOT Python 유틸리티 문법 검증 | `python3 -m py_compile` | `scripts/*.py` (`sync_version.py`, `build_packages.py`, `clean_github_release_assets.py`) 바이트코드 컴파일 |
| **TS-08** | Express REST API 통합 테스트 (`TS-08-01`~`TS-08-07`) | `tests/api.test.ts` | 격리 임시 디렉터리에서 서버 기동, `/api/system-status`, `/api/fleet/security` 비밀키 은닉 및 `POWERCONTROLLER_MASTER_KEY` 403/200 가드, 운영자 RBAC/감사 로그 CSV/WOL 진단/`verify-state` 및 초기 `admin` 부트스트랩 검증 |
| **TS-09** | 서버 네트워크·SSRF·WOL 유틸리티 | `tests/unit.test.ts` | `server/networkUtils.ts` IPv4 검증, RFC1918/CGNAT/루프백 허용, 메타데이터·공인 IP 차단, 범위 확장, MAC 정규화, 문자열 정제, 포트 검증, 102바이트 WOL 매직 패킷 |
| **TS-10** | 서버 ECDH 페어링 암호화 & WebSocket 프레임 | `tests/unit.test.ts` | `server/pairingCrypto.ts` ECDH P-256 공유 비밀키 대칭성·비정상 키 거부·4자리 SAS 순서 독립성·랩 키 결정성, `server/wsFrame.ts` RFC 6455 소/중/대형 프레임 인코딩 |
| **TS-11** | Fleet 로스터·CSV·프로필·호스트 매핑 | `tests/unit.test.ts` | `src/utils/fleetRosterUtils.ts` RFC-4180 CSV 파싱/이스케이프, 잘못된 IP 행 필터링, 백엔드 호스트 매핑, 프로필 정합성, IP 정수 변환, 단축 타이머 포맷 |
| **TS-12** | 서버 저장소 가드·규칙 정규화·대기 큐 | `tests/unit.test.ts` | `server/fleetStoreHelpers.ts` 경로 탈출 차단, 원격 규칙 정제·64건 상한, TTL/만료 처리, SSRF 필터링 |
| **TS-13** | 서버 LAN 전송·병렬 풀·루프백 소켓 | `tests/unit.test.ts` | `server/lanTransport.ts` 인터페이스/HWID/브로드캐스트 탐색, `runPool` 순서/동시성 제한, 루프백 TCP 프로브·Raw JSON·v3.0 암호화 왕복 |
| **TS-14** | Fleet 페어링·큐·원격 규칙 정규화 | `tests/unit.test.ts` | `src/utils/fleetRosterUtils.ts` `normalizePairRequest`, `normalizeQueueItem`, `normalizeRemoteRule` 스네이크/카멜 호환 및 기본값 |
| **TS-15** | 서버 LAN 리스너·HWID DHCP 마이그레이션 | `tests/unit.test.ts` | `server/lanListeners.ts` DHCP IP 변경 시 로스터·규칙·큐 이관 및 TCP/UDP 리스너 생명주기 |
| **TS-16** | 서버 WebSocket 업그레이드·Fleet 라우터 | `tests/unit.test.ts` | `server/wsUpgrade.ts` CSWSH 403 차단·Ping/Pong 제어 프레임, `server/fleetRoutes.ts` SSRF 차단 및 대기 큐 응답 |
| **TS-17** | UX 공용 헬퍼 유틸리티 (`uxHelpers.ts`) | `tests/unit.test.ts` | 상대 시간 포맷, 정시 예약 오늘/내일 힌트, 파괴적 전원 판별, `once`/매일/요일/간격 규칙 다음 실행일·요약 계산, 설정 미저장 변경 감지 |
| **TS-18** | 우측 상단 알람 시계 & 트레이 UTF-8 인코딩 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | `alarmClockHelpers.ts` 기본값·클램핑·포맷·긴급도·위치 클래스, CMake `/utf-8` 및 한글 트레이 문자열 유니코드 검증 |
| **TS-19** | 중복 예약 시각 & 비파괴 알람 우선 실행 | `tests/unit.test.ts`, `cpp/apps/power_controller_main.cpp` | 충돌 없는 고유 규칙 ID 생성, 활성 규칙 중복 `HH:MM` 카운트, 비파괴 알람 우선 정렬 및 C++ 다중 인덱스 트리거 검증 |
| **TS-20** | 사용자 확인 후 셀프 업데이트 (`updateHelpers.ts`) | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | 자동 확인 기본값·영속화, 건너뛴 버전/수동 확인 모달 게이트, 다운로드 용량 및 한/영 진행 단계 포맷 검증 |
| **TS-21** | ETA · 빠른 예약 · 검색 필터 · 위젯 재개 & 회귀 | `tests/unit.test.ts` | 완료 예정 시각(`ETA`) 계산, 빠른 예약 24시 롤오버, 규칙·로그 필터링, 컴팩트 위젯 `minimal_bar` 재개 및 테이블 전체 선택 회귀 검증 |
| **TS-22~TS-29** | 백업·복원, 병합/Undo, 대규모 모듈 분리 & 모달 가드 | `tests/unit.test.ts` | Schema v1 백업 왕복·병합/교체·Undo, 타임스탬프 파일명, `vite.config.ts` 청크 분리, `App`/`Desktop`/`Fleet`/`Server`/`Scripts`/`Backup` 모듈 분리 |
| **TS-30 / BK-01~BK-11** | 백업 스키마·병합 서브 모듈 & `v3.5.0` 정리 회귀 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts` | `backupSchema`, `backupMerge` 단일 모듈 검증·배럴 re-export 및 레거시 Python/스크립트 생성기/저가치 DLL 제거 회귀 검증 |
| **TS-31** | 전 모달·위젯 ARIA 접근성 감사 | `tests/unit.test.ts` | 전 모달 `role="dialog"`/`aria-modal`/`aria-labelledby`/`Escape`, 알람 시계·위젯·라이선스/오늘의 작업 모달 ARIA 속성 |
| **TS-32** | 원형 SVG 카운트다운 진행 링 애니메이션 | `tests/unit.test.ts` | `CountdownProgressRing` `stroke-dashoffset` 계산, 웹·데스크톱·컴팩트 위젯 연동 및 일시정지/최종 10초 상태 전환 |
| **TS-33** | 카테고리별 빠른 프리셋 필터링 | `tests/unit.test.ts` | `quickPresets.ts` 카테고리 매핑(`Quick Breaks`/`Shift Endings`/`Maintenance`), `QuickPresetCategoryFilter` 웹·컴팩트 드롭다운 연동 |
| **TS-34** | 13차 전수 자아성찰 버그 수정 & SSOT 일관성 | `tests/unit.test.ts` | `useCompactWidgetPrefs` 경계 정제·저장, `useDesktopTimerState` 대기 시간 동기화, `CUSTOM_PORT` 가드, 탭/토글/토스트 ARIA, 전 스택 SSOT 일치 |
| **TS-35** | 사용자 정의 커스텀 빠른 프리셋 & 라벨 | `tests/unit.test.ts` | `quickPresets.ts` 커스텀 CRUD·정제·24개 상한·병합 그룹, `CustomQuickPresetModal` 최소 1분 검증 및 웹·데스크톱·컴팩트 위젯 연동 |
| **TS-36** | 주간 스케줄 타임라인 & 충돌 감지 뷰 | `tests/unit.test.ts` | `scheduleTimeline.ts` 요일 파싱(숫자/한/영), `stacked`/`destructive_overlap`/`proximity` 충돌 탐지, 웹·데스크톱 토글 및 마커 수평 분산 |
| **TS-37** | 관제 그룹·태그·지연시간 배지 & 마이크로 인터랙션 | `tests/unit.test.ts` | `normalizeHostTags`, CSV `;` 왕복, 지연시간 등급(`fast`/`good`/`slow`), 그룹 평균 지연, `/api/fleet/host/meta` 롤백, 필터 초기화, CSS 모션 클래스 |
| **TS-38 / BK-08** | 스마트 사전 종료 가드 & 자동 연기·백업 호환 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts` | CPU/보호 앱/연기 횟수 클램핑, 실측 OS 프로세스 연동, `alarm`/`screenoff` 예외, Schema v1 `preShutdownGuards` 복원 |
| **TS-39 / BK-09** | `SoundEngine`/스케줄 가드, Pass 3 캐시/포트 & 볼륨/프리셋 백업 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts` | `SoundEngine` NaN 가드, 만료 `once` 규칙 처리, `rules_sync` 캐시 보존, 페어링 만료, `soundVolume`/`customPresets` 백업 왕복 |
| **TS-40** | `v3.2.1` 전수 자아성찰(Deep Audit) 회귀 방지 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | `clear` 규칙 캐시, 커스텀 포트 보존, `\uXXXX`/서로게이트 페어/`U+FFFD`, 취소 가능 모달, 빈 시크릿 기준값, CSV 롤백, WS 1 MB/제어 프레임 가드 |
| **TS-41 / BK-10** | `v3.3.0` 네트워크·디스크 유휴 가드 & Schema v1 하위 호환 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts`, `tests/api.test.ts`, `cpp/tests/cpp_v3_test.cpp` | `formatIoRate`, 임계치 클램핑, busy/idle/fail-open 판정, 연기 상한/비파괴 예외, Schema v1 구버전 백업 기본값 보충, Express·C++20·Web/Desktop 연동 |
| **TS-42~TS-46 / BK-11** | `v3.3.1`~`v3.4.0` 업데이터·매니페스트·데스크탑 알람 시계 오버레이 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts`, `cpp/tests/cpp_v3_test.cpp` | 서명 CDN URL·TLS 1.2 폴백·매니페스트 검증·부분 파일 정리, OS 데스크탑 상단 GDI 오버레이(`HWND_TOPMOST`) & `BK-11` 백업 호환 |
| **TS-47** | `v3.6.1` Deep Audit & MSVC/시계/정시 예약/마스터 키 UI 회귀 | `tests/unit.test.ts`, `tests/api.test.ts` | `static_cast<int>(sz.cx)` & `9-DLL` 표기, `sync_timer_state` 데스크탑 시계 즉시 갱신, Web 대기 정시 예약 실시간 sync/reset, `masterKeyRequired` 조건부 UI & `TS-08-05` API 가드, 요일 필/알람 규칙 전달 |
| **TS-48** | `v3.6.2` 한글 UTF-8 호스트명 · 가상 NIC 필터링 & HWID 중복 제거 | `tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp` | `isValidUtf8`/`normalizeToUtf8`·`choosePreferredHostname`, `isVirtualAdapterName`·게이트웨이 물리 NIC 선택·실사용 서브넷 판별, `reported_ip` 세션 전달 및 동일 HWID 다중 IP 1행 병합 |
| **TS-49 ~ TS-53 / BK-12** | `v3.6.3` 암호/라이선스/예외/에너지/감사 회귀 | `tests/unit.test.ts`, `tests/backupHelpers.test.ts`, `tests/api.test.ts` | AES-256-GCM v3.1·Ed25519 `PCR4`·휴일 예외(`BK-12`)·절전 리포트·RBAC/부트스트랩(`TS-08-06`/`TS-08-07`)·웹 스케줄러/Smart Guard/`guard_defers_used`·설정 취소 롤백 회귀 |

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
- **TS-02-03 (원격 라이선스 검증 및 제거된 데모 엔드포인트 가드)**
  - **절차**: 공백 키 전달 및 `fetch` 모의 응답(`/api/license/verify`) 검증 (`POST /api/license/demo-key`는 `v3.5.0`에서 제거)
  - **기대 결과**: 공백 키 즉시 거부, 유효 응답 시 Pro/Enterprise 메타데이터 정상 매핑.

### TS-03: WebView2 C++20 양방향 JSON-RPC 브리지
- **TS-03-01 (런타임 및 앱 역할 감지)**
  - **절차**: 브라우저 환경(`window.chrome.webview` 미존재)과 `?app=scheduler`, `powernetworkscheduler.local`, `powercontroller.local` 조건별 호출
  - **기대 결과**: 브라우저에서는 `false` 반환, URL 쿼리 및 가상 호스트에 따라 `'scheduler'` 또는 `'client'` 정확히 판별.
- **TS-03-02 (비동기 RPC 상관관계 및 이벤트 리스너 격리)**
  - **절차**: `invokeCppHostRpc('get_system_idle_ms')` 호출 중 모의 WebView2 응답 수신, 예외를 던지는 리스너와 정상 리스너 동시 등록
  - **기대 결과**: 요청 `id`와 일치하는 응답 객체 정상 resolve, 한 리스너의 예외가 다른 리스너(`remote_command`) 전달을 중단시키지 않음.

### TS-04: 다국어(i18n) 선호 관리
- **TS-04-01 (언어 자동 감지 및 수동 선호 관리)**
  - **절차**: `saveLanguagePreference('ko')` → `getInitialLanguage()` → `clearLanguagePreference()` 순차 실행
  - **기대 결과**: 저장 시 `source: 'manual'`, 초기화 후 OS/브라우저 로케일 기반 `source: 'auto'` 복귀.
- *(레거시 Python/Inno 스크립트 생성기 `scriptGenerators.ts`는 `v3.5.0`에서 공식 빌드/인스톨러 파이프라인 일원화에 따라 제거되었습니다.)*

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

### TS-08: Express REST API 통합 테스트 (`tests/api.test.ts`, 6/6)
- **사전 조건**: `npm run build`로 `dist/server.cjs` 빌드 완료
- **절차**: 격리 임시 디렉터리와 동적 빈 포트에 `dist/server.cjs`를 기동하여 `/api/system-status`, `/api/fleet/security`(`masterKeyRequired: false` 및 `POWERCONTROLLER_MASTER_KEY` 활성 시 미입력/오입력 `403`·일치 시 `200` 회전 검증 `TS-08-05`), 제거된 `/api/license/demo-key`(`404`) → `/api/license/verify`, `/api/fleet/host`(SSRF 외부/메타데이터 IP 차단 + 사설 LAN CRUD) 호출
- **기대 결과**: 평문 시크릿 미노출, 짧은 시크릿·미인가 `masterKey`·위변조 라이선스·외부 IP 차단, 유효 요청 정상 처리.

### TS-06: C++20 네이티브 코어 통합 단위 테스트 (`cpp_v3_test.cpp`)
- **대상 스위트**:
  1. `testCryptoVectors`
  2. `testStrictProtocolV3AndAntiReplay`
  3. `testHwidLicensingAndQuotas`
  4. `testLoopbackTcpUdpTransportAndRpc` (SSRF LAN 경계, WOL 매직 패킷, Live TCP/UDP 루프백, RPC)
  5. `testSelfUpdaterAndUserConfirmation` (SemVer, URL 화이트리스트, 사용자 승인 게이트, PE MZ + SHA-256, Client/Scheduler 역할 격리)
  6. `testEcdhPairingAndPersistentSession` (P-256 ECDH, 4자리 SAS, 영속 세션 9989 양방향 통신)
  7. `testDeepAuditRegressions` (Depth-aware JSON 추출, `disconnectAllSessions`, 예약 취소)
  8. `testTrayStateAndHostControls` (`get_system_idle_ms`, `set_sleep_prevention`, `preShutdownSync`, 제거된 `set_display_brightness`/`set_system_mute`/`set_always_on_top` 거부 검증)
  9. `testSharedCrossLanguageVectors`, `testOsTelemetryAndGuards`, `testDesktopClockRpc`, `testDesktopClockRpcExpanded`

### TS-07: Python 유틸리티 스크립트 문법 검증
- **절차**: `python3 -m py_compile scripts/*.py`
- **기대 결과**: 패키징·버전 동기화·릴리스 정리 Python 스크립트 전체가 구문 오류 없이 컴파일 성공.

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

### TS-18: 우측 상단 알람용 시계 & Windows 트레이 UTF-8 (`src/utils/alarmClockHelpers.ts`, `cpp/`)
- **TS-18-01 (알람 시계 기본값 및 정규화)**: `DEFAULT_ALARM_CLOCK_SETTINGS` 및 `normalizeAlarmClockSettings`가 우측 상단(`top-right`) 기본 위치, 불투명도(`40~100`), 글자 크기(`14~28`) 경계 클램핑을 정확히 수행하는지 검증.
- **TS-18-02 (시계 포맷·긴급도·위치 클래스)**: `formatAlarmClockTime`, `formatAlarmClockDate`, `getAlarmClockUrgency`, `getAlarmClockPositionClass`, `formatShortCountdown` 출력 검증.
- **TS-18-03 (MSVC `/utf-8` & 한글 트레이 UTF-8 정합)**: `cpp/CMakeLists.txt`와 `scripts/build_packages.py`에 `/utf-8` 컴파일러 플래그가 포함되어 Windows 시스템 트레이 한글 깨짐이 방지되는지 소스 회귀 검증.

### TS-19: 예약 시간 중복 적용 & 동시 실행 우선순위 (`src/utils/uxHelpers.ts`, `cpp/apps/power_controller_main.cpp`)
- **TS-19-01 (고유 규칙 ID 충돌 방지)**: `generateUniqueRuleId`가 동일 밀리초 내 연속 생성에서도 중복 ID를 만들지 않는지 검증.
- **TS-19-02 (동일 `HH:MM` 중복 횟수 집계)**: `countOverlappingRuleTimes`가 활성화된 규칙의 동일 시각 중복만 정확히 집계하는지 검증.
- **TS-19-03 (비파괴 알람 우선 실행 & C++ 동시 트리거)**: `sortTriggeredRulesNonDestructiveFirst`가 `alarm`/`notify`를 전원 종료·재시작보다 먼저 배치하고, `power_controller_main.cpp`가 인덱스 기반 `rkey`와 `stable_sort`로 중복 예약 누락 없이 실행하는지 검증.

### TS-20: 사용자 확인 기반 셀프 업데이트 (`src/utils/updateHelpers.ts`)
- **TS-20-01 (업데이트 확인 설정 영속화)**: `loadAutoUpdatePrefs` / `saveAutoUpdatePrefs`가 `autoCheckOnStartup` 기본값(`true`)과 `skippedVersion`을 저장·복원하는지 검증.
- **TS-20-02 (확인 모달 자동 열기 게이트)**: `shouldAutoOpenUpdateModal`이 건너뛴 버전의 자동 팝업을 억제하되 수동 확인(`isManualCheck=true`) 또는 더 높은 새 버전(`v3.0.3`)에서는 모달을 열어 사용자 승인을 요청하는지 검증.
- **TS-20-03 (전송 크기·단계 라벨 포맷)**: `formatUpdateBytes` (`B`/`KB`/`MB`) 및 `getUpdateStageLabel` (`ko`/`en`) 출력 검증.

### TS-21: 완료 예정 시각(ETA) · 빠른 예약 · 규칙/로그 필터 & 위젯·관제 회귀 (`src/utils/uxHelpers.ts`)
- **TS-21-01 (완료 예정 시각 계산)**: `formatEstimatedCompletionTime`이 `0` 이하에서 `null`, 당일/익일 자정 롤오버 시 `ETA HH:MM:SS` / `완료 예정 내일 HH:MM:SS`를 반환하는지 검증.
- **TS-21-02 (정시 예약 빠른 타깃)**: `resolveScheduleQuickTarget`이 `+30m`, `+1h` 자정 넘김 롤오버와 `18:00`, `23:00` 고정을 정확히 계산하는지 검증.
- **TS-21-03 (규칙 및 로그 검색 필터)**: `filterScheduleRules`(`all`/`active`/`paused` + 대소문자 무시 검색)와 `filterActivityLogs` 정확성 검증.
- **TS-21-04 (컴팩트 위젯 재개 & 호스트 테이블 회귀)**: `resolveCompactPrimaryAction` 상태 매핑, `CompactWidget.tsx` 슬림 바(`minimal_bar`)의 `resume` 분기 및 `FleetHostMatrix.tsx` 전체 선택 체크박스·미사용 `Check` 임포트 제거 회귀 검증.
- **TS-21-05 (웹 로그 검색/복사 패리티 & 알람 시계 접근성)**: `WebLogsTab.tsx`의 `filterActivityLogs` 실시간 검색·클립보드 복사 동등성 및 `TopRightAlarmClock.tsx`의 `aria-label`·`aria-expanded` 접근성 속성 검증.

### TS-22: JSON 백업·복원 & 번들 코드 스플리팅 (`src/utils/backupHelpers.ts`, `vite.config.ts`)
- **TS-22-01 (백업 스냅샷 왕복 복원)**: `createBackupSnapshot` / `serializeBackupSnapshot` / `parseAndValidateBackup` / `applyBackupSnapshot`가 환경설정·웹/데스크톱 규칙·즐겨찾기를 무손실 복원하는지 검증.
- **TS-22-02 (잘못된 백업 차단 및 새니타이징)**: 빈 값/깨진 JSON/비지원 `appId`/`schemaVersion`/2MB 초과 파일 차단, 볼륨·잠금 시간·알람 시계 범위 클램핑 및 `__proto__` 등 위험 키 제거 검증.
- **TS-22-03 (청크 분할 및 지연 로딩 회귀)**: `vite.config.ts`의 `manualChunks`(`vendor-react`, `vendor-motion`) 설정(`vendor-charts` 제거 확인), `App.tsx` 주요 탭·모달 `React.lazy` 적용 및 설정 화면 `BackupRestoreCard` 연동 검증.

### TS-23: 실시간 무새로고침 백업 복원 미리보기 & 모듈 분리 (`BackupRestoreCard.tsx`, `useBackupRestoreSync.ts`, `useCompactWidgetPrefs.ts`, `src/components/compact/*`)
- **TS-23-01 (백업 요약 메타데이터)**: `summarizeBackupSnapshot`가 설정 개수·웹/데스크톱 규칙 수·즐겨찾기 수·핵심 미리보기 필드 및 `BACKUP_RESTORED_EVENT` 상수를 정확히 반환하는지 검증.
- **TS-23-02 (미리보기 → 실시간 적용 흐름)**: `BackupRestoreCard.tsx`가 가져온 백업을 즉시 덮어쓰지 않고 미리보기 후 `Apply Live` 승인으로 적용하며, `App.tsx`/`useDesktopController.ts`/`AdvancedScheduler.tsx`/`FavoritesManager.tsx`가 `useBackupRestoreSync`로 새로고침 없이 즉시 반영하는지 검증.
- **TS-23-03 (집중 훅·위젯 서브 컴포넌트 추출 회귀)**: `useBackupRestoreSync.ts`, `useCompactWidgetPrefs.ts`, `CompactWidgetShared.ts`, `CompactConfigDrawer.tsx`, `CompactControlSections.tsx` 추출 및 배선 상태 검증(`TS-21-04` 보존).

### TS-24: 전체 설정 백업·병합/교체/되돌리기(Undo) & 데스크톱/서버 라우트 모듈 분리 (`backupHelpers.ts`, `BackupRestoreCard.tsx`, `useDesktopHostPrefs.ts`, `server/fleet*Routes.ts`)
- **TS-24-01 (Schema v1 확장 호환성)**: 위젯 디자인/크기/투명도/글꼴/유예시간/강제종료 옵션 왕복 저장·복원 및 기존 구형 Schema v1 백업 하위 호환·범위 클램핑 검증.
- **TS-24-02 (병합/교체 및 Undo 델타 계산)**: `mergeBackupObjectLists` / `resolveBackupMergeStats` / `applyBackupSnapshot({ mode: 'merge' | 'replace' })`가 기존 규칙 보존·ID 업데이트·추가 건수 계산 및 원클릭 되돌리기 복원을 정확히 수행하는지 검증.
- **TS-24-03 (UI 제어 및 모듈 추출 회귀)**: `BackupRestoreCard.tsx`의 `Merge`/`Replace` 라디오 그룹·`Undo` 버튼 및 `useDesktopHostPrefs.ts`·`fleetDiscoveryRoutes.ts`·`fleetSecurityRoutes.ts` 배선 검증.

### TS-25: `App.tsx` 상태 훅 및 레이아웃/모달 서브 컴포넌트 분리
- **TS-25-01 (`App.tsx` 슬림화 및 배선 회귀)**: `useWebLogsAndNotifications`, `useWebAppPreferences`, `useWebSettingsDraft`, `useWebTimerController`, `WebNotificationToast`, `DesktopShellLayout`, `WebExplorerWindow`, `WebExplorerModals` 8개 모듈 존재·배선 및 `App.tsx` `<650` 라인 유지 검증.

### TS-26: 대형 훅·스케줄러·업데이트 배너·설정 모달 분리 & 복제/일괄 제어 헬퍼 (`schedulerRuleHelpers.ts`, `src/hooks/*`, `src/components/scheduler|update|settings/*`)
- **TS-26-01 (`schedulerRuleHelpers` 순수 유틸 검증)**: `duplicateScheduleRule`(고유 ID·`days` 클론·`isActive: true`·`lastExecuted` 초기화), `setAllScheduleRulesActive`(불변 일괄 토글), `getBulkRuleToggleState`(`empty`/`all_active`/`all_paused`/`mixed`), `getNextOccurrenceDate`/`getNextOccurrenceString`(`once`/`daily`/`weekly`/`interval`/일시정지), 요일/타입/모드 라벨 헬퍼 검증.
- **TS-26-02 (모듈 분리 및 공개 export 회귀)**: 데스크톱/플리트/업데이트 훅 7종, `schedulerRuleHelpers.ts`, 스케줄러·업데이트·웹/데스크톱 설정 서브 컴포넌트 7종 존재 및 상위 래퍼 배선/re-export 유지 검증.

### TS-27: `App.tsx` 잔여 웹 레이아웃 컨테이너 분리
- **TS-27-01 (웹 워크스페이스 컨테이너 추출 회귀)**: `WebWorkspaceFrame.tsx`, `WebSimulatorOverlay.tsx`, `WebCompactWidgetStage.tsx` 존재·배선 및 `App.tsx` `<615` 라인 유지 검증.

### TS-28: 타이머·데스크톱·위젯·업데이트 UI 및 서버 `fleetRoutes` 잔여 모듈 분리 + 접근성/Escape 가드
- **TS-28-01 (UI 서브 패널 추출 및 UX 안전 가드)**: `src/components/timer/*`(6종), `src/components/desktop/*`(4종), `src/components/compact/CompactWidgetDesigns.tsx`, `src/components/update/UpdateModalSections.tsx` 존재·배선, `CompactWidget` `minimal_bar`·`TS-21-04` 보존, `UpdateModal` `Escape` 닫기(설치 중 차단) 및 `aria-label` 접근성 검증.
- **TS-28-02 (서버 라우트 분리 및 SSRF 가드 회귀)**: `server/fleetRulesRoutes.ts`, `server/fleetRosterRoutes.ts`, `server/fleetDispatchRoutes.ts` 존재·`fleetRoutes.ts` 5대 라우트 등록 배선, `FleetRoutesContext`/`TcpCommandV3Ack`/`createFleetRouter` export 유지 및 `isAllowedLanIpv4` SSRF 가드 유지 검증.

### TS-29: 잔여 유틸·서버 리스너·상용 보안·데스크톱 컨트롤러/뷰 분리 + 백업 타임스탬프/충돌 요약·모달 접근성 감사
- **TS-29-01 (스크립트 생성기 & 백업 스키마/병합 분리 + 타임스탬프 파일명/업데이트 요약)**: `src/utils/scripts/pythonScriptTemplate.ts`, `innoSetupTemplate.ts`, `src/utils/backup/backupSchema.ts`, `backupMerge.ts` 분리·re-export 유지, `buildBackupFilename` 기본값(`YYYYMMDD`) 호환 및 `{ includeTime: true }` 시 `YYYYMMDD-HHMMSS` 파일명 생성, `applyBackupSnapshot({ mode: 'merge' })` 반환 `updatedWebRules`/`updatedDesktopRules`/`updatedFavorites` 및 `BackupRestoreCard.tsx` 충돌 요약 배너 검증.
- **TS-29-02 (서버 LAN 리스너 & 상용 보안 훅 분리)**: `server/lanPairingListener.ts`, `server/lanSessionListener.ts`, `server/lanBeaconListener.ts` 분리·`isAllowedLanIpv4` SSRF 가드 유지 및 `server/lanListeners.ts` `createLanListeners` 조합, `src/hooks/useCommercialLicenseState.ts`, `useHostCommandExecutor.ts` 분리 및 `useCommercialSecurity.ts` 공개 타입/반환 계약 유지 검증.
- **TS-29-03 (데스크톱 컨트롤러/뷰 추가 분리 & 모달 Escape/ARIA 감사)**: `src/hooks/useDesktopTimerState.ts`, `useDesktopRulesAndEco.ts`, `src/components/desktop/DesktopSecondaryWindows.tsx`, `DesktopOverlays.tsx` 분리·배선 유지, `CommercialLicenseModal`, `LicenseTermsModal`, `StartupTodayTasksModal`의 `Escape` 닫기 및 `role="dialog"`/`aria-label` 접근성 속성 검증(`SmartAdvisorModal.tsx` 제거 확인 포함).

### TS-30 & BK-01~BK-11: 모듈화 백업 헬퍼 · `v3.5.0` 정리 회귀
- **BK-01 ~ BK-11 (`tests/backupHelpers.test.ts`, 11/11)**:
  - `backupSchema.ts` 및 `backupMerge.ts` 스냅샷 생성, 손상 JSON·프로토타입 오염(`__proto__`) 차단, 2MB 제한, `Merge`/`Replace` 병합 델타·충돌 카운트·타임스탬프 파일명(`buildBackupFilename`), `preShutdownGuards`(네트워크/디스크 I/O 포함), 실수 `soundVolume` + `customPresets`, OS 데스크탑 상단 알람 시계(`desktop-top`/`top-center`) 하위 호환·클램핑 검증.
- **TS-30-01 (`tests/unit.test.ts`)**: `src/utils/backup/*` 배럴 export 계약, 레거시 Python/스크립트 생성기/저가치 3종 DLL 제거 이후 9대 핵심 DLL 체계 유지 검증.

### TS-31: 전 모달·위젯 ARIA 접근성 감사 (`tests/unit.test.ts`)
- **TS-31-01**: `WebSettingsModal`, `DesktopSettingsModal`, `CommercialLicenseModal`, `LicenseTermsModal`, `StartupTodayTasksModal`, `UpdateModal`, `CompactWidget`, `TopRightAlarmClock`의 `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-label`, `Escape` 키 핸들러 정합성 검증.

### TS-32: 원형 SVG 카운트다운 진행 링 애니메이션 (`CountdownProgressRing.tsx`)
- **TS-32-01**: `CountdownProgressRing` 컴포넌트 존재·SVG `circle` `strokeDashoffset` 계산·`isPaused`/`isFinalTenSeconds` 상태 스타일링 및 `WebTimerControlTab`, `DesktopControlTab`, `CompactWidget` 연동을 검증.

### TS-33: 카테고리별 빠른 프리셋 필터링 (`src/utils/quickPresets.ts`, `QuickPresetCategoryFilter.tsx`)
- **TS-33-01**: `PRESET_CATEGORIES`, `filterQuickPresetsByCategory`, `resolveQuickPresetCategory`가 `all`/`breaks`/`shift`/`maintenance` 카테고리를 정확히 분류·필터링하고 `WebTimerControlTab`, `DesktopControlTab`, `CompactControlSections`에 연동되었는지 검증.

### TS-34: 13차 전수 자아성찰(Deep Audit) 회귀 방지 & 크로스 스택 SSOT 검증
- **TS-34-01 (자아성찰 버그 수정 & ARIA 회귀 검증)**:
  - `useCompactWidgetPrefs.ts`의 `COMPACT_PREF_BOUNDS`, `parseClampedCompactInt`, `sanitizeCompactFont`, `sanitizeCompactDesign` 경계 클램핑·화이트리스트 정제·`localStorage` 동기 저장 및 `CompactConfigDrawer.tsx` `Number.isFinite` 가드 검증.
  - `useDesktopTimerState.ts`의 `wasTimerRunningRef` + `useEffect`를 통해 대기 상태에서 `inputH`/`inputM`/`inputS` 변경 시 `remainingSeconds`/`totalSeconds`가 즉시 동기화되고 정지 스냅샷은 보존되는지 검증.
  - `server.ts`의 `CUSTOM_PORT`(`1..65535`) 범위 검증 및 `DesktopMainUtilityWindow`(`role="tablist"`, `role="tab"`, `aria-selected`, `role="status"` `aria-live="polite"`), `WebTimerModeSelector`/`DesktopControlTab`(`aria-pressed`) ARIA 속성 검증.
- **TS-34-02 (크로스 스택 단일 버전 원천 일관성)**:
  - `package.json` 버전을 기준으로 `self_updater.hpp`, `self_updater.cpp`, `build_cpp.bat`, `scripts/build_packages.py`, `scripts/clean_github_release_assets.py`, `scripts/sync_version.py`, `.github/workflows/release.yml`, `src/types.ts`, `manifest.json`, `docs/PATCHNOTES.md`, `docs/patch_notes.md`, `README.md`가 모두 동일 버전(`v3.6.2`)으로 일치하는지 검증.

### TS-35 ~ TS-37: 커스텀 빠른 프리셋 · 주간 타임라인/충돌 뷰 · 관제 그룹/태그/지연 배지 (`v3.1.0`)
- **TS-35-01**: `quickPresets.ts` 커스텀 프리셋 CRUD/24개 상한/병합·`CustomQuickPresetModal` 최소 1분 검증(`totalSeconds < 60`) 및 웹·데스크톱·컴팩트 위젯 배선 검증.
- **TS-36-01**: `scheduleTimeline.ts` 파싱/7일×24시간 배치/`stacked`·`destructive_overlap`·`proximity` 충돌 판정 및 `WeeklyScheduleTimeline` `stableNow`·`staggerPct` 배선 검증.
- **TS-37-01**: `fleetRosterUtils.ts` 태그 정규화/CSV 왕복/지연 배지/그룹 요약 및 `fleetRosterRoutes.ts` `/api/fleet/host/meta`·롤백/필터 초기화·`index.css` 마이크로 인터랙션 검증.

### TS-38 & BK-08: 스마트 사전 종료 가드 · 실측 프로세스 텔레메트리 · 자동 연기 & 백업 호환 (`v3.2.0`)
- **TS-38-01 (`tests/unit.test.ts`)**: `preShutdownGuards.ts`의 프로세스 토큰 정제·24개 상한·CPU(`10..95%`)/연기 시간(`1..60분`)/최대 연기(`0..10회`) 클램핑, `.exe`/부분 토큰 매칭, CPU+앱 동시 평가, `alarm`/`screenoff` 예외, `maxAutoDefers` 소진 시 정상 실행 및 `systemStatus.ts`·`system_telemetry.cpp`·`webview2_rpc_router.cpp`·`useWebTimerController.ts`·`useDesktopTimerState.ts`·`useDesktopRulesAndEco.ts`·`PreShutdownGuardCard`·`AutoDeferAlertBanner`·`FinalWarningOverlay` 배선 검증.
- **BK-08 (`tests/backupHelpers.test.ts`)**: Backup Schema v1 `preShutdownGuards` 내보내기·정제/클램핑·`applyBackupSnapshot` 복원 검증.
- **TS-08-01 확장 (`tests/api.test.ts`)**: `GET /api/system-status` 응답의 `activeProcesses` 실측 OS 프로세스 배열 및 선택 `netIoKBps`/`diskIoKBps` 검증.

### TS-39 ~ TS-40 & BK-09: 런타임 복원력 & `v3.2.1` 전수 자아성찰(Deep Audit) 회귀 방지
- **TS-39-01 / TS-39-02 (`tests/unit.test.ts`)**: `SoundEngine` NaN 가드, 만료 `once` 규칙·간격 가드, `collectStartupTodayTasks` 복원력, 서버 `rules_sync` 캐시 보존, 커스텀 포트 스캔, 페어링 만료 및 클라이언트 훅 정합성 검증.
- **BK-09 (`tests/backupHelpers.test.ts`)**: 실수 `soundVolume`(`0.00-1.00`) 및 `customPresets` replace/merge/이벤트 동기화 왕복 검증.
- **TS-40-01 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp`)**: `network_scheduler_main.cpp` `clear` 규칙 캐시(`ack_has_rules_count`)·커스텀 포트 보존, `power_controller_main.cpp` 재정렬·중복 안전 `rkey`(`seen_in_pass`/`dup_ord`) 및 `headless_timer_action` 15초 취소 모달, `win32_webview2_host` `Cancel Action` 버튼/안내, `crypto_v3.cpp` `\uXXXX`/서로게이트 페어/`U+FFFD` 정규화, `useWebSettingsDraft` 빈 시크릿 기준값, `useFleetRosterActions` CSV 포트/`is_self`/롤백, `server/wsUpgrade.ts` TCP 분할 청크 버퍼링·1 MB 상한·초대형 제어 프레임 차단 검증.

### TS-41 & BK-10: 네트워크·디스크 유휴 가드 & 실측 OS I/O 텔레메트리 (`v3.3.0`)
- **TS-41-01 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp`)**: `networkGuardEnabled`/`networkThresholdKBps`/`diskGuardEnabled`/`diskThresholdKBps` 평가·클램핑·`formatIoRate`·Fail-Open 동작 및 Express/C++20/Web/Desktop 전 경로 배선 검증.
- **BK-10 (`tests/backupHelpers.test.ts`)**: 구버전 Schema v1 `preShutdownGuards` 하위 호환 및 네트워크/디스크 임계치 클램핑 검증.

### TS-42: 자동 업데이트(Self-Updater) 근본 결함 수정 & Deep Audit (`v3.3.1` ~ `v3.3.2`)
- **TS-42-01 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp`)**: `isTrustedReleaseUrl` 쿼리 스트링(`?` 이후) `&` 허용 및 경로 `&`/`..`/`#` 거부, `>1024..<=4096` 장문 서명 CDN URL 허용, `parseReleaseApiJson` `"assets"` 배열 전용 스캔 및 쿼리 제거, 듀얼 인스톨러 SHA-256 교차 오염 방지, `ScopedComSta`, `%TEMP%` 폴백, `UpdateModal` `stage === 'error'` 처리, `.github/workflows/release.yml` `sha256sum` 해시 출력 검증.
- **TS-42-02 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp`)**: Win10 TLS 1.3(`0x2000`) 강제 제거 및 TLS 1.2 폴백, `WINHTTP_ACCESS_TYPE_NO_PROXY` 우회 재시도, `isWritableDirectory` 쓰기 가능성 프로브, `github-production-release-asset-<hex>.s3.amazonaws.com` 정밀 허용(임의/비hex S3 차단), `useGitHubReleaseCheck`/`UpdateModal`/`GitHubUpdateBanner` `checkError` 노출 검증.

### TS-43 ~ TS-44: 매니페스트 검증·오류 분류·Web/Desktop 배선 & `v3.3.3` Deep Audit 회귀
- **TS-43-01 (`tests/unit.test.ts`)**: `isValidSemverTag`, `isTrustedReleaseDownloadUrl`, `isSafeGitHubHtmlUrl`, `sanitizeExpectedSha256`, `sanitizeInstallerFilename`, `validateReleaseManifest`(draft/태그/비신뢰 URL/손상 SHA-256 거부, 듀얼 인스톨러 해시 격리), `formatHttpUpdateError`, `classifyUpdateError`, `UPDATE_STATUS_SYNC_EVENT` 및 Web/Desktop 설정·모달 배선 검증.
- **TS-44-01 (`tests/unit.test.ts`)**: `UpdateModal` `assetMissing` 404 URL 합성 차단·진행률 클램핑·클립보드 예외/타이머 정리, `UpdateModalSections` 오류/완료 메시지 중복 제거, `GitHubUpdateBanner` `htmlUrl` 검증, `cppWebViewBridge` `{ ...params, id, method }` 키 보호, `self_updater.cpp` `failAndCleanup` 부분 다운로드 삭제·플러시 오류 검사·고유 쓰기 프로브 파일명·단일 폴백 UAC 재시도 검증.

### TS-45 ~ TS-46 & BK-11: OS 데스크탑 상단 독립 알람 시계 오버레이 · 확장 생명주기 & 백업 호환 (`v3.4.0`)
- **TS-45-01 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp::testDesktopClockRpc`)**: `DesktopMainUtilityWindow.tsx` 내부 앱 바 시계 제거, `DesktopOverlays.tsx`·`WebExplorerModals.tsx` WebView2 DOM 억제(`!isCppWebView2Runtime()`), `useDesktopHostSync.ts`·`useWebRuntimeSync.ts`의 `sync_desktop_clock`·`desktop_clock_action` 양방향 동기화, `win32_webview2_host.cpp` `WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_LAYERED | WS_EX_NOACTIVATE`·`SPI_GETWORKAREA`·`WM_UPDATE_DESKTOP_CLOCK` 및 `webview2_rpc_router.cpp` `sync_desktop_clock`/`get_desktop_clock` 검증, `TS-18-01`·`TS-18-02` 기본값(`top-center`/`desktop-top`)·Schema v1 호환·`computeNextAlarmForDesktopClock` 검증.
- **TS-46-01 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp::testDesktopClockRpcExpanded`)**: 레거시 `'docked'`/`'top-right'` 자동 마이그레이션 및 커스텀 모서리 보존·손상 JSON 복구(`loadAlarmClockSettings`/`saveAlarmClockSettings`), 비활성/평일(`평일`)/주말(`주말`)/중복 시각(`x2`)/만료 일회성(`once`) 다중 스케줄 계산, `AlarmClockOptionsCard`/`DesktopSettingsModal` 옵션 UI 및 C++20 Win32 우클릭 컨텍스트 메뉴(`IDM_CLOCK_*`)·더블클릭(`WM_LBUTTONDBLCLK`)·창 정리(`DestroyWindow(clk)`)·클라이언트 전용 소유권(`AppRole::ClientAgent`)·일시정지/재개/중지 생명주기 및 잘못된 크기(`xl -> md`)/음수 잔여초(`-42 -> 0`) 정규화 검증.
- **BK-11 (`tests/backupHelpers.test.ts`)**: Backup Schema v1에서 `desktop-top`/`top-center` 알람 시계 설정 왕복 및 구버전 `'docked'`/`'top-right'` 하위 호환·범위 클램핑(`opacity: 10 -> 45`, `size: 'xl' -> 'md'`) 검증.

### TS-47: `v3.6.1` 전수 자아성찰(Deep Audit) 회귀 검증 (`tests/unit.test.ts`, `tests/api.test.ts`)
- **TS-47-01 (`tests/unit.test.ts`)**: `win32_webview2_host.cpp` `static_cast<int>(sz.cx)` 및 `9-DLL` 주석 정합성, `power_controller_main.cpp` `sync_timer_state` → `DesktopClockConfig` 즉시 동기화, `useWebTimerController.ts` `computeScheduleCountdownSeconds` 기반 대기 정시 예약 실시간 sync/reset, `WebSettingsSystemSections.tsx`/`DesktopSettingsModal.tsx`의 `masterKeyRequired` 조건부 확인 키 입력 UI, `App.tsx` `TopRightAlarmClock` `rules` 전달, `SchedulerRuleForm.tsx`/`DesktopSchedulerHistoryTabs.tsx` 요일 멀티 선택 필, `scripts/build_packages.py` `9 Pure Custom Native Hardware DLLs` 문구 일관성 검증.
- **TS-08-05 (`tests/api.test.ts`)**: `POWERCONTROLLER_MASTER_KEY` 설정 환경에서 `GET /api/fleet/security` `masterKeyRequired: true` 반환 및 확인 키 미입력/오입력 시 `POST /api/fleet/security` `403` 차단·정상 키 입력 시 `200` 시크릿 회전 검증.

### TS-48: `v3.6.2` 한글 UTF-8 호스트명 · 가상 NIC 필터링 & 동일 HWID 중복 병합 (`tests/unit.test.ts`, `cpp/tests/cpp_v3_test.cpp`)
- **TS-48-01 (`tests/unit.test.ts`)**: `choosePreferredHostname`이 정상 한글 호스트명을 `U+FFFD` 치환 문자·원시 IP 덮어쓰기로부터 보호하고 손상 값을 복구하는지 검증, `isVirtualInterfaceName`(`vEthernet`/`WSL`/`VirtualBox`/`VMware`/`docker0`/`veth`/`Tailscale` vs `이더넷`/`Wi-Fi`), `selectPreferredInterface`·`selectActiveSubnetBroadcasts`·`isIpInActiveLanSubnets`가 게이트웨이 물리 NIC(`192.168.219.105`)만 선택하고 가상 대역을 배제하는지 검증, `deduplicateRosterByHwid`가 동일 `HWID` 5개 중복 행(`127.0.0.1`, `172.27.144.1`, `192.168.219.105`, `172.28.32.1`, `192.168.56.1`)을 실사용 LAN IP 1행으로 병합·큐/규칙 이관하는지 검증.
- **`testUtf8AndActiveLanFiltering` (`cpp/tests/cpp_v3_test.cpp`)**: C++20 `isValidUtf8`/`containsUtf8ReplacementChar`/`normalizeToUtf8`·`jsonEscape`/`jsonExtractString` 한글 UTF-8 왕복 검증, `NetV3Transport::isVirtualAdapterName`·`selectPreferredInterface`·`selectActiveSubnetBroadcasts` 검증, TCP `9989` 세션에서 `reported_ip` 기반 역방향 제어 프레임 전달 검증.

### TS-49 ~ TS-53 & BK-12: `v3.6.3` 상용·운영 하드닝 & Deep Audit 회귀 (`tests/unit.test.ts`, `tests/backupHelpers.test.ts`, `tests/api.test.ts`)
- **TS-49-01..04 (`tests/unit.test.ts`)**: `AES-256-GCM` v3.1 봉투 왕복·변조/시각 편차 거부, `Ed25519 PCR4` 라이선스 서명/HWID/만료 검증, 휴일/시험기간 예외(`skip`/`only`) 판정, 절전 에너지 절감량(kWh/KRW/CO2/CSV) 계산 검증.
- **TS-50-01 / TS-51-01 / TS-53-01 (`tests/unit.test.ts`)**: `operatorSession` 사용자/토큰 영속화, 마스터 키 기반 초기 `admin` 부트스트랩, `announce`·재시도·WebView2 안내·C++ `PCR4`/트레이 Smart Guard, 웹 스케줄러 영속화·`guard_defers_used` 동기화·`DesktopSettingsModal` 취소 복원 회귀 검증.
- **BK-12 (`tests/backupHelpers.test.ts`)**: Backup Schema v1 `scheduleExceptions` 내보내기·검증·병합·복원 검증.
- **TS-08-06 / TS-08-07 (`tests/api.test.ts`)**: 운영자 RBAC(`viewer`/`operator`/`admin`), 감사 로그 CSV, WOL 진단, `verify-state`, `POWERCONTROLLER_MASTER_KEY` 기반 초기 `admin` 부트스트랩(미입력/오입력 거부) 검증.

---

## 3. 테스트 실행 방법

```bash
# 1) TypeScript 단위 테스트 전체 (Node.js + tsx, 122/122 = unit 110 + backupHelpers 12)
npm test

# 2) TypeScript 타입 검사 & 프로덕션 빌드 검증
npm run lint
npm run build

# 3) Express REST API 통합 테스트 (빌드 후 실행, 8/8)
npm run test:api

# 4) C++20 네이티브 코어 단위 테스트 (GCC / G++, 13/13)
npm run test:cpp

# 5) Python 유틸리티 문법 검증 및 버전 SSOT 동기화 확인
python3 scripts/sync_version.py
python3 -m py_compile scripts/*.py
```
