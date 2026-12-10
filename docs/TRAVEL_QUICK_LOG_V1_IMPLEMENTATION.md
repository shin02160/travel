# Travel Quick Log v1.0 구현 기록

검토일: 2026-12-09 (Asia/Seoul). 기준: 사용자 제공 `My_Travel_Hub_Quick_Log_Implementation_Spec_v1.0.md`.
브랜치: `codex/travel-quick-log-v1`, 시작 커밋: `2df63368dec9eaf6bdc2610eeaa023ab104bcd13`.

**현재 결과는 로컬 검증용 MVP와 외부 연동 준비 코드다. 전체 P0 인수 완료·운영 사용 가능 상태가 아니다.** 운영 배포, 운영 데이터 변경, 유료 서비스 도입, 기존 Notion 권한 확대는 수행하지 않았다. 기능은 기본 OFF다.

## Phase 0 — 현행 분석과 결정

| 영역 | 확인 결과 / 유지 방안 |
|---|---|
| 실행 구조 | React 19 / Vite 8 / Zustand 5 / Node 24. `src/main.jsx` → `NotionTravel.jsx`. 기존 API는 Vercel 함수 및 Vite 개발 middleware를 사용한다. AGENTS.md는 발견되지 않았다. |
| 탐색 | 기존 12개 상세 메뉴·해시 URL·PIN·필터를 유지한다. 새 기능이 ON인 빌드에만 독립 빠른 기록/Inbox 진입점을 추가한다. |
| 인증 | 여행 PIN과 기존 관리자 세션은 기록 소유자 인증으로 재사용하지 않는다. 새 cookie namespace 및 소유자/여행 허용 목록을 둔다. 현재 단일 소유자 암호 인증은 로컬 샌드박스용이다. |
| 디자인 | 기존 Journey Editorial/Soft Editorial 토큰, 폰트, 연한 녹색 표면, 버튼·테두리 규칙을 재사용한다. 모바일 빠른 기록 타일은 80px, 상세는 인라인 전환, PC는 목록/상세 분리다. |
| Notion | 기존 읽기 API 및 승인된 체크리스트 쓰기 경로를 변경하지 않는다. 기존 읽기 연동의 Notion 버전은 2026-03-11이다. |
| Place Notes | 읽기 전용 참조 코드와 연결된 스키마를 확인했다. 장소 마스터와 방문 기록이 분리되어 있다. 재방문은 장소를 복제하지 않고 별도 방문으로 연결하는 계약이 필요하다. 검증된 쓰기 API는 찾지 못했다. |
| Meal Note | 읽기 전용 참조 코드와 Meal Log 스키마를 확인했다. Notion 입력 원칙·공유 여부·코치 의견을 보호해야 한다. 실제 개인 섭취 확인 전 식단을 만들지 않는다. |
| 저장소 | Redis만으로 장기 원본을 보관하거나 Vercel `/tmp`를 사용하지 않는다. 신규 서비스 계약 없이 검증할 수 있도록 Node 내장 SQLite를 로컬 전용 어댑터로 구현했다. |

### ADR: 운영 연결 보류

외부 서비스·권한을 승인 없이 도입하지 않기 위해 운영 쓰기는 fail closed로 둔다. SQLite 어댑터는 `VERCEL` 또는 `NODE_ENV=production`에서 명시적으로 차단한다. API 플래그를 켜도 운영 저장소가 없으면 503이다. 기존 여행 목록/상세 기능은 이 설정과 독립적으로 동작한다.

운영 전 필요한 결정은 소유자 인증 공급자, 트랜잭션 영구 DB, 비공개 파일 저장소, 재시도 작업자/큐다. 기존 계정·요금·백업 정책을 확인한 뒤 선택해야 한다. 이 문서는 특정 유료 상품 가입을 전제하지 않는다.

## Phase 1 — 로컬 수집·Inbox·오프라인 MVP

- 도착/출발/식사 시작·종료/쇼핑/영수증/사진/음성 파일/메모를 수집한다. 클릭 시각을 파일 해시 계산·네트워크보다 먼저 고정한다. 장소 미확인도 저장하며, 유일한 진행 중 여행만 자동 선택한다. 완료 여행은 과거 날짜를 명시해야 한다.
- UTC, IANA 시간대, 현지 날짜, 오프셋과 시간 정밀도를 보관한다. 날짜만 있는 기록에 자정을 만들어 넣지 않는다. DST 누락/중복 시각을 확인하고 임의 해석하지 않는다.
- 메타데이터와 원본 파일을 IndexedDB 트랜잭션으로 저장한다. PBKDF2/AES-GCM 암호화, 메모리에만 존재하는 키, 잠금 후 원문 숨김을 적용했다. 암호를 잊으면 복구할 수 없으므로 암호화 백업이 필요하다. 브라우저 저장소 삭제·OS 정리는 여전히 자료 유실 위험이다.
- Service Worker는 공개 앱 shell·정적 assets만 캐시한다. API, 사진, 인증 응답은 캐시하지 않는다. 앱이 닫힌 iOS에서 백그라운드 전송을 보장하지 않으며, 다시 열고 잠금 해제/재로그인 후 동기화한다.
- 같은 captureId/Idempotency-Key와 최초 요청 원문을 유지한다. 업로드는 init → bytes → complete이며, 크기·형식·서명·SHA-256 확인 후에만 완료 처리한다. 실패해도 로컬 원본을 지우지 않는다. 파일 제한은 8개, 파일당 3MiB다.
- Inbox 필터·건수·상세·뒤로 가기, 메모/장소/여행/시간 정정, 필드별 확인·추정·미확인과 근거, 보류/검토 재개, 원본 미리보기, 반영 계획 미리보기를 제공한다. 실제 외부 반영 버튼은 활성화하지 않는다.
- 별도 소유자 세션은 30분, 수집 전용 기기 토큰은 30일이다. 토큰은 해시만 저장하고 여행 범위를 제한한다. PIN/관리자 cookie로 기록 권한을 얻을 수 없다. CSRF Origin, 요청 크기·빈도 제한, revision 충돌 및 변경 이력을 검증한다.
- 음성은 파일 가져오기만 지원한다. 브라우저 녹음·음성 전사·EXIF 자동 해석은 구현하지 않았다.

## Phase 2 — 정합성 계약 및 dry run

외부 데이터는 변경하지 않는다. 확인된 거래 ID가 없는 같은 브랜드/금액은 합치지 않는다. 금액은 정수 최소 화폐 단위로 변환하며, 결제 채널/자금 수단/확정 원화를 구분한다. 온라인 주문만으로 방문·섭취를 만들지 않는다. 미확인 영양/수분은 null이다.

`travel-log-sync.js`는 향후 어댑터의 계약이다. 소유자+원본키+대상+revision 작업 원장, lease, 대상별 부분 실패, 생성 응답 유실 시 조회·조정, 안전한 제한 재시도를 가짜 어댑터로 검증했다. **실제 Notion adapter, 운영 worker, 영수증 최종 첨부, 최종 DB의 기존 거래 수정/연결 승인은 아직 없다.** 계획 검증을 실제 집계 검증으로 간주하면 안 된다.

### 후속: 주문·결제·환불 검토

Inbox 상세에 사용자 확인 거래 구분(주문표/결제/환불/환전·ATM), 원결제 및 주문표 선택을 추가했다. 연결은 같은 소유자·여행의 기록만 API에서 허용한다. 기존 capture 원문은 변경하지 않고 별도 근거와 변경 이력에 저장한다.

`quickLogFinancial.js`와 `QuickLogFinancialReview.jsx`는 통화별 검토 합계를 제공한다. 주문표·환전은 제외, 동일 거래 ID·일치한 금액/연결의 자료는 한 번만 계산, 식별 근거가 다른 동일 금액은 별도 거래로 유지한다. 금액/연결 충돌은 자동 해결하지 않는다. 환불은 확인된 같은 여행·통화의 원결제와 연결하고 음수 기여액으로 계산한다. 누적 환불이 원결제를 넘으면 해당 환불들을 보류한다. 합계의 안전한 정수 범위 초과는 null로 표시한다.

API dry run의 지출 대상은 이 검토를 통과해야 한다. `amountMinor`는 원본 양수 금액, `contributionMinor`는 결제 양수/환불 음수다. 향후 어댑터는 구분·원거래 관계를 확인한 후 매핑해야 하며, 현재 외부 쓰기는 계속 0건이다. 주문표를 이미 존재하는 Notion 지출로 전환하는 통합 기능은 여전히 후속 범위다.

추가 검증: 모델/금액/환불 5개와 API 여행 격리·dry run 1개를 추가하여 **전체 251/251**, Chromium **27/27**, lint 및 OFF/ON build 통과. 기존 메뉴201 결과는 직전 단계 결과를 보존한다. [거래 검토 모바일 증적](qa/quick-log/finance-review-390.png).

## Phase 3·4 — 제한된 준비 결과 / 후속 범위

하루 마감 누락 후보와 보수적인 Meal/Place 대상 계획은 로컬 함수로 제공한다. AI 추출, 일기 생성, 영양·수분 실제 연동, Apple Watch, 위치 후보 검색, 사진 자동 묶음은 미구현이다. 완료 여행 상태·공유·사용자 평가·코치 의견을 자동 변경하는 경로는 없다.

## 후속: 백업 복구·오프라인 캐시 (2026-12-10)

암호화 백업은 한 IndexedDB 읽기 트랜잭션에서 최신 여행 context·기록·첨부를 읽는다. 이전의 잠금 해제 시점 context를 내보내던 문제를 수정했다. 복원 시 보관함 암호, AES-GCM 인증, record/captureId·원본 관계, 첨부 수·크기·SHA-256을 모두 검증한 후 insert-only 트랜잭션으로 저장한다. 잘못된 암호/변조/파일 누락/중복 자료/기존 보관함 충돌은 부분 저장 없이 실패한다. 최대 백업은 64MiB이며 원본 암호화 형식 v1은 유지한다. 기존 백업도 같은 암호와 정상 원본을 포함하면 복원할 수 있다.

`QuickLogBackupRestore.jsx`는 파일 선택 → 보관함 암호 → 검증 후 복원 흐름과 실패 안내를 제공한다. 인증 암호를 서버로 보내지 않으며, 복원 성공은 Notion 반영 완료를 의미하지 않는다. 복원 후에도 서버 전송에는 별도 소유자 로그인이 필요하다.

`scripts/travel-log-shell-plugin.mjs`는 HTML/manifest/worker 코드 해시로 빌드별 공개 캐시를 구분하고 해당 빌드의 HTML을 worker에 포함한다. 설치 실패 시 불완전한 새 캐시만 제거하며 이전 캐시를 유지한다. 다른 앱 캐시·API·개인 사진·query URL은 건드리지 않는다. 새 온라인 HTML을 예전 오프라인 캐시에 덮어쓰지 않는다.

검증: 전체 자동 테스트 **254/254**, 기존 Chromium 기능 **27/27**, 암호화 백업 복원 Chromium **12/12** 및 WebKit **12/12**, lint/OFF·ON build 통과. 캐시 설치 실패·버전 변경·개인 API 제외는 별도 테스트 3개로 검증했다. WebKit 전체 흐름의 offline `page.reload`는 여전히 내부 오류로 실패하므로 iPhone Safari 완료로 판정하지 않는다. 단축어 실기기 서명·공유/재전송은 이번 단계에서 완료하지 않았다. 운영 재배포·환경변수 변경·외부 쓰기 없음.

추가 변경: `src/quickLogVault.js`, `QuickLogBackupRestore.jsx`, `TravelQuickLog.jsx`, `public/travel-log-sw.js`, `vite.config.js`, `scripts/travel-log-shell-plugin.mjs`, 합성 QA 서버·복원 브라우저 스크립트·shell 테스트. [복원 화면 증적](qa/quick-log/backup-restored-390.png).

## iPhone Shortcuts PoC

`shortcuts/travel-quick-log/README.md`의 세 unsigned 파일과 생성 스크립트를 제공한다. 구조 검사만 수행했다. iPhone 설치/서명/실행·Siri·공유 시트 권한·네트워크 실패 복구는 미검증이다. 자동 식사 세션 연결과 공유 파일 자동 업로드도 미구현이다. 따라서 IOS-01 완료가 아니다.

## 변경 파일과 책임

| 파일 | 내용 |
|---|---|
| `src/quickLogModel.js` | 수집 모델·시간/세션/검증·하루 마감 |
| `src/quickLogVault.js`, `src/quickLogTransport.js` | 암호화 로컬 원본·백업·멱등 재전송 |
| `src/quickLogIntegration.js` | 근거별 대상 계획·중복 후보·금액 정합성 |
| `src/components/TravelQuickLog.jsx`, `.css`, `QuickLogOriginals.jsx` | 수집·Inbox·기기 토큰·원본 UI |
| `server/travel-log.js`, `travel-log-auth.js`, `travel-log-store.js`, `travel-log-sync.js` | 독립 API·인증·로컬 DB·향후 작업 원장 |
| `api/travel-log.js`, `vite.config.js`, `vercel.json` | 신규 경로 연결 |
| `src/components/NotionTravel.jsx`, `src/journeyNavigation.js`, `src/main.jsx` | 플래그 기반 진입·탐색·공개 shell 등록 |
| `public/travel-log-sw.js` | 공개 정적 shell 오프라인 캐시 |
| `.env.example`, `.gitignore` | 기본 OFF와 로컬 DB 제외 |
| `tests/quick-log-*.test.mjs` | 모델·API·정합성·동기화 테스트 |
| `qa/travel-quick-log.playwright.mjs`, `qa/fixtures/quick-log.png`, `scripts/quick-log-qa-server.mjs` | 실제 로컬 API와 합성 데이터 브라우저 검증 |
| `scripts/build-quick-log-shortcuts.py`, `shortcuts/travel-quick-log/*` | 재현 가능한 unsigned 단축어 PoC |

## 검증 결과

- `npm run lint`: 통과.
- `npm test`: 245/245 통과(기존 232 + 신규 13). 로컬 서버 연결을 차단하는 sandbox EACCES가 발생한 실행은 제외하고, 연결 허용 후 재실행 결과다.
- `npm run build`: 기본 OFF 통과. 별도 ON 빌드도 통과하고 lazy chunk/manifest가 생성된다.
- Chromium Quick Log: 26/26 통과. 실제 로컬 API·SQLite memory·합성 파일만 사용했다.
- 기존 전체 메뉴 클릭/터치/키보드/스크롤 회귀: 201/201 통과(기능 OFF).
- WebKit: 오프라인 reload에서 내부 오류가 재현되어 실패. iPhone Safari 대체 합격으로 처리하지 않았다.
- 단축어 3개 plist 파싱·액션 구조 확인. 서명/컴파일/실기기 실행 확인은 하지 않았다.
- `git diff --check`: 오류 없음. 기존 의존성 audit의 12건(중간4/높음7/치명1)은 이번 변경에서 수정하지 않았다. 신규 의존성 없음.

증적: [결과 JSON](qa/quick-log/results.json), [모바일 수집](qa/quick-log/capture-390.png), [320px Inbox](qa/quick-log/inbox-320.png), [PC Inbox](qa/quick-log/inbox-1440.png). 화면의 여행·금액은 QA 합성 데이터다. 운영 화면 증적이 아니다.

전체 명세 53건의 상태는 [QA 매트릭스](TRAVEL_QUICK_LOG_V1_QA.md)에 있다. 로컬 합격, 함수/가짜 어댑터 검증, 미구현, 실기기 미검증을 구분했다.

## 개발 실행·마이그레이션·복구

1. Node 24에서 `npm ci`. `.env.example`의 새 항목을 로컬 환경에만 설정한다. `VITE_TRAVEL_LOG_ENABLED=true`, `TRAVEL_LOG_ENABLED=true`, `TRAVEL_LOG_LOCAL_SANDBOX=true`, `TRAVEL_LOG_STORE=sqlite`가 모두 필요하다.
2. 별도 owner UUID 및 허용 trip UUID 배열을 지정한다. owner 암호는 12자 이상이며, 16바이트 random salt와 Node scrypt 64바이트 결과를 base64url `salt:hash` 형식으로 설정한다. 실제 암호/토큰을 소스·단축어에 넣지 않는다.
3. `npm run dev` 후 `#tab=quicklog`로 진입한다. 소유자 로그인 → 기기 보관함 암호 → 기록 순서다. 운영 PIN은 이 화면을 열지 못한다.
4. 로컬 SQLite schema v1은 최초 실행 시 신규 `log_records`만 생성한다. 기본 `.travel-log-dev/inbox.sqlite`는 git 제외다. 기존 Notion DB나 여행 데이터를 migration하지 않는다. 로컬 DB에는 암호화되지 않은 서버 데이터가 있으므로 실제 민감정보 수집에 사용하지 않는다.
5. 롤백은 두 기능 플래그 OFF 및 재빌드다. 원본 보존을 위해 SQLite/IndexedDB를 자동 삭제하지 않는다. 브라우저 보관함은 먼저 암호화 백업을 내보낸다. 백업은 기존 보관함을 덮어쓰지 않으며 별도 브라우저에서 복원한다. 서버 복구는 중지 상태에서 DB/WAL 일관 백업으로 검증해야 한다.
6. 공개 캐시 버전은 `travel-log-sw.js`에서 관리한다. 운영 도입 시 서비스워커 업데이트·캐시 교체·기존 보관함 migration과 브라우저 저장소 한도 검증이 필요하다.

## 운영 전 필수 후속 작업

2026-12-10 후속: PostgreSQL 비동기 저장소와 기존 단일 소유자 인증·비공개 원본·작업 lease 경로를 구현했고, 전체262 및 PostgreSQL 브라우저27 검증을 통과했다. 실제 DB는 연결하지 않았다. 설정·마이그레이션·권한·롤백 및 공급자 선택 미확정 사항은 [운영 DB 연결 준비](QUICK_LOG_POSTGRES_SETUP.md)에 있다. 운영 UI는 계속 OFF이며 실제 서비스 생성/권한 부여는 사용자 승인 전까지 보류한다.

1. 운영 소유자 인증·영구 DB·비공개 파일·worker 공급자 승인 및 실제 어댑터 구현. 사용자별 권한·백업/복원·삭제/보존 정책 검증.
2. 제한된 테스트 데이터로 Notion/Place Notes/Meal Note 쓰기 계약과 원본키 저장 위치 승인. 실제 DB 스키마 변경이 필요하면 별도 승인. 공유·코치 의견·확정 원화 보존을 통합 검증.
3. 거래 수정·환불·중복 연결 승인 UX, AI 추출 근거/실패 처리, 원본 삭제/보존 UI 구현.
4. iPhone Safari 오프라인/저장 공간/재로그인/앱 종료 복귀, 단축어 서명/파일 큐/첨부 업로드/세션 연결, VoiceOver·확대 검증. 현재 WebKit 실패 원인 해결.
5. 이 단계들을 통과한 뒤 사용자 승인에 따라 preview/운영 활성화. 기반 커밋 `64a20d4`는 Quick Log OFF 상태로 운영 배포됐고, 백업·PostgreSQL 후속 변경은 아직 미배포다. Quick Log 실제 데이터 쓰기 0건이다.
