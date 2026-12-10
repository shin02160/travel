# Quick Log PostgreSQL 연결 준비

2026-12-10. **코드 및 로컬 검증 완료, 실제 DB 연결·스키마 적용·운영 활성화 전**이다. 이번 작업은 새로운 서비스, DB, 계정, 권한을 만들지 않았다. 운영 프로젝트의 환경변수 이름을 읽기 전용으로 확인했으며 PostgreSQL/Quick Log 연결 항목은 없었다. 비밀값은 조회하지 않았다.

## 결정안

사용자가 신규 DB 구성안 검토를 선택했다. 실시간 요금제 조회와 제안 자원·지역·권한·비용 비교는 [신규 DB 검토안](QUICK_LOG_NEW_DATABASE_REVIEW_2026-12-10.md)에 정리했다. 권장안은 Neon Free의 Preview 전용 자원이며, 아직 생성 승인을 받은 상태가 아니다.

사용자가 승인한 PostgreSQL 계정에 Quick Log 전용 DB를 두는 구성을 우선 제안한다. 기존 PostgreSQL 계정이 있다면 신규 서비스 계약 없이 별도 DB/제한 역할을 사용할 수 있다. 계정이 없으면 Vercel Marketplace의 PostgreSQL 제공자 또는 다른 관리형 PostgreSQL 중 보관 용량·지역·백업·비용을 확인한 후 선택해야 한다. 아직 공급자나 유료 요금제를 선택하지 않았고 무료 사용을 보장하지 않는다.

초기 첨부 원본은 DB의 비공개 BYTEA에 보관한다(파일당 3MiB, 기록당 8개). 인터넷에서 직접 조회할 공개 URL이 없으며, 앱 API가 소유자 인증·여행 소속을 검사한 뒤 반환한다. 큰 사진/음성의 장기 보관·DB 백업 용량은 공급자 선택 때 산정한다. 규모가 커지면 비공개 Blob 어댑터를 추가하되 공개 파일로 전환하지 않는다. DB 자체의 암호화·백업·복원 보장은 공급자 설정 검증이 필요하다.

소유자 인증은 **프로젝트에 지정한 단일 소유자 계정**으로 유지한다. 별도 12자 이상 암호의 scrypt 해시, 30분 HttpOnly/SameSite=Strict/Secure 세션, DB에 저장하는 시도 제한, 해시로만 보관하는 수집 전용 기기 토큰을 사용한다. 여행 PIN/기존 관리자 cookie는 쓰기 인증이 아니다. 계정별 로그인·SSO·MFA 공급자를 새로 도입한 것은 아니다. 다중 소유자가 필요하면 인증 공급자와 계정 매핑을 별도 설계해야 한다.

## 구현한 것

- `server/travel-log-postgres.js`: pg pool 기반 비동기 저장소. 트랜잭션은 같은 client에서 실행하며 모든 입력은 SQL 매개변수로 전달한다. capture 유일키·최초 payload hash, row lock/revision, 변경 이력, 원본 bytes, 세션/기기/시도 제한을 보관한다.
- `server/travel-log.js`·`travel-log-auth.js`: SQLite와 PostgreSQL 양쪽을 await해 동작한다. DB 드라이버 예외 문구나 접속 문자열을 응답/로그에 쓰지 않는다. 스키마가 없으면 503이며 요청 처리 중 DDL을 실행하지 않는다.
- 첨부 init/stage/complete는 잠금·트랜잭션으로 처리한다. 동시 init의 다른 해시는 충돌 처리하고, 재전송이 이미 complete인 파일을 staged로 되돌리지 않는다.
- 작업 원장에 claim token을 두어 lease가 만료된 작업자의 완료/실패 결과가 새 작업자의 상태를 덮어쓰지 못하게 했다. 생성 결과가 불명확하면 재조회·조정만 수행한다. 실제 외부 작업자·Notion adapter는 아직 연결하지 않았다.
- `migrations/travel-quick-log/001_records.sql`: 별도 `travel_quick_log` schema·records·schema_migrations를 추가한다. 기존 앱/Notion 테이블을 변경하거나 삭제하지 않는다. PUBLIC 접근을 허용하지 않는다.
- `scripts/travel-log-db.mjs`: 기본은 무접속 계획 출력. 조회 확인 및 적용은 명시적인 별도 모드다.
- 의존성: 운영 `pg@8.23.1`, 개발 테스트 전용 `@electric-sql/pglite@0.6.3` 고정. 기존 npm audit 12건은 유지됐고, 새 두 직접 패키지에는 감사 항목이 없었다. 기존 경고를 이번에 해결한 것은 아니다.

## 아직 연결하지 않은 것

실제 PostgreSQL 호스트/TLS 연결, migration/app 역할 권한, 풀러 설정, 동시 다중 연결 부하, 클라우드 장애 복구, PITR·파일 보존/삭제, iPhone Safari와 단축어 실행, AI/Notion/Meal Note/Place Notes 쓰기는 미검증 또는 미구현이다. 로컬 PGlite는 실제 PostgreSQL SQL 엔진이지만 한 연결을 직렬화해 테스트하므로, 관리형 서버와의 TCP/TLS 및 다중 연결 경쟁 검증을 대체하지 않는다.

## 승인 후 설정 순서

1. 공급자·지역·비용·백업 정책과 별도 테스트 DB를 정한다. 실제 여행 데이터가 있는 DB를 테스트 대상으로 사용하지 않는다. **이 단계는 사용자 승인 전까지 진행하지 않는다.**
2. migration 역할과 제한된 runtime 역할을 분리한다. runtime 역할에는 전용 schema USAGE, schema_migrations SELECT, records SELECT/INSERT/UPDATE만 부여한다. CREATE/DROP/다른 프로젝트 테이블 접근은 부여하지 않는다. 아래는 승인된 역할 이름으로 바꿔 운영자가 적용할 권한 템플릿이다.

```sql
GRANT USAGE ON SCHEMA travel_quick_log TO approved_runtime_role;
GRANT SELECT ON travel_quick_log.schema_migrations TO approved_runtime_role;
GRANT SELECT, INSERT, UPDATE ON travel_quick_log.records TO approved_runtime_role;
```

3. 로컬의 안전한 환경에서 migration URL만 지정하고 명시적으로 적용한다. URL/암호를 채팅·소스·CLI 인수에 넣지 않는다. `TRAVEL_LOG_MIGRATION_DATABASE_URL`은 Vercel runtime에 등록하지 않는다.

```text
TRAVEL_LOG_STORE=postgres
TRAVEL_LOG_POSTGRES_APPROVED=true
TRAVEL_LOG_MIGRATION_APPROVED=true
TRAVEL_LOG_MIGRATION_DATABASE_URL=<별도 승인된 migration-role URL>

node scripts/travel-log-db.mjs --plan
node scripts/travel-log-db.mjs --apply --confirm=quick-log-schema-v1
```

4. runtime 역할로 읽기 전용 schema 확인을 수행한다. 드라이버는 인증서 검증을 강제하며 URL의 sslmode/sslcert 같은 SSL 옵션이 이를 덮어쓰지 않게 제거한다. 자체 서명 인증서 서버는 현재 지원 범위가 아니다.

```text
TRAVEL_LOG_STORE=postgres
TRAVEL_LOG_POSTGRES_APPROVED=true
TRAVEL_LOG_DATABASE_URL=<승인된 runtime-role URL>

node scripts/travel-log-db.mjs --check
```

5. 별도 Preview에서 소유자 UUID, 허용 여행 UUID 배열, 신규 소유자 암호 해시를 설정하고 합성 기록으로 수집·첨부·복원·격리를 검증한다. 환경변수는 서버용이며 VITE_로 노출하지 않는다. migration 비밀값을 삭제/분리한다.
6. 실제 계정·DB 및 기기 검증 후, 별도 배포 승인에 따라 `TRAVEL_LOG_ENABLED=true`와 build용 `VITE_TRAVEL_LOG_ENABLED=true`를 설정·재빌드한다. 현재는 두 플래그 OFF다. 이 문서나 `*_APPROVED` 변수 자체가 사용자 승인을 대체하지 않는다.

## 롤백·보존

기능을 OFF로 되돌리고 검증된 이전 배포를 사용한다. 기록 DB·파일·IndexedDB를 자동 삭제하지 않는다. additive schema를 지우는 자동 down migration은 제공하지 않는다. 전용 DB 스냅샷 복원과 앱 재조회 검증을 Preview에서 수행한 후 운영한다. 만료 세션/시도 제한 정리, 원본 보존 기간·삭제 요청 처리는 별도 운영 정책 및 승인된 정리 작업이 필요하다.

## 검증 증거

- 전체 자동 테스트 262/262 통과(기존254 + PostgreSQL 관련8).
- PGlite: schema 반복 적용, runtime DDL 없음, 유일 원본/충돌/rollback/SQL 입력 격리/시도 제한, 실제 API 소유자 세션·토큰·비공개 업로드, 첨부 충돌, 완료 상태 유지, 작업 claim 갱신, 파일 시스템에 DB 저장 후 재실행 보존.
- Chromium→실제 로컬 API→PostgreSQL 엔진: 27/27 통과. 클라우드 자격 증명·운영 Notion 데이터 사용 없음.
- lint, 기능 OFF·ON build 통과. 실제 DB 관련 CLI는 `--plan`만 실행했다. `--apply`, 클라우드 `--check`, 서비스 생성·권한 부여·운영 배포는 실행하지 않았다.

참조: [node-postgres 트랜잭션](https://node-postgres.com/features/transactions), [매개변수 쿼리](https://node-postgres.com/features/queries), [TLS/연결 URL 옵션](https://node-postgres.com/features/ssl), [PGlite API](https://pglite.dev/docs/api), [Vercel Storage](https://vercel.com/docs/storage).
