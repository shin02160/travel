# 신규 PostgreSQL DB 구성안

검토일: 2026-12-10 (Asia/Seoul). 요청 범위는 **새 DB 구성안 검토**이며 생성 승인이 아니다. 설치/생성/환경변수 변경/권한 부여/클라우드 마이그레이션을 실행하지 않았다.

## 권장 결정

**Neon Free를 Vercel Marketplace로 설치하고 `travel-quick-log-preview` 전용 자원을 만들어 Preview에서 먼저 검증한다.** 운영 DB나 기존 다른 프로젝트에는 연결하지 않는다. 현재 `nf-fromm-ac` 팀의 Neon 설치 목록은 비어 있으며, read-only 상품 조회에서 `free_v3`(Free, 카드 불필요), `launch_v3`, `scale_v3`를 확인했다. 따라서 기존 설치의 요금제를 변경할 필요가 없다. 실제 생성 직전에 견적이 Free인지 다시 확인한다.

| 후보 | 현재 공식 요금·한도 | 판단 |
|---|---|---|
| Neon Free | $0, DB 1GB, 월100 CU-hours/프로젝트, egress5GB, 짧은 복원창 | Preview 권장. 무료 한도는 장기 사진 보관·운영 가용성 보장이 아니다. |
| Neon Launch | 사용량제, compute $0.106/CU-hour + DB $0.35/GB-month; history·snapshot 등 별도 | 검증 후 운영 후보. 유료 전환은 별도 승인. |
| Supabase Free / Pro | Free DB500MB·파일1GB, 1주 비활동 시 pause. Pro $25/월부터, DB8GB·일별 백업7일 포함 | 통합 Auth/Storage를 함께 도입할 경우 대안. 현재 어댑터는 별도 Storage/Auth 기능을 사용하지 않는다. |

출처: [Neon 가격](https://neon.com/pricing), [Supabase 가격](https://supabase.com/pricing). 오래된 Neon 0.5GB 안내 대신 현재 가격표와 실시간 Vercel 상품의 1GB를 사용했다. 공개 가격과 Marketplace 최종 견적이 다르면 생성하지 않고 재검토한다.

요금 예시(가정): Launch에서 compute20 CU-hours·DB1GB-month만 계산하면 약 **$2.47/월**, 100 CU-hours·2GB-month는 **$11.30/월**이다. 이는 단가를 적용한 계산이며 실제 예상 청구액이 아니다. history·추가 branch·snapshot·egress·세금·Vercel 사용료·향후 파일 저장소 비용은 별도다. 자동 유료 전환/요금제 변경은 수행하지 않는다.

## 검토 가능한 생성 명세

| 항목 | 제안 값 |
|---|---|
| Vercel 팀 / 연결 프로젝트 | `nf-fromm-ac` / `travel`만 |
| 자원 이름 / 상품 / 요금제 | `travel-quick-log-preview` / Neon Postgres / `free_v3` |
| 지역 | `aws-us-east-1`(미국 Virginia). 현재 travel 함수의 `iad1`과 가까운 지역을 우선 제안. 미국 저장에 동의하지 않으면 생성 전에 지역·함수 배치를 다시 결정한다. |
| 연결 범위 | Preview만. Production·다른 프로젝트 연결 안 함. |
| Auth / Realtime / AI / Object Storage | 새 기능은 모두 사용하지 않음. 특히 설치 화면의 Auth 기본 ON을 OFF로 변경. 현재 소유자 인증 유지. |
| DB schema | `travel_quick_log`의 신규 records/schema_migrations만 |
| 실행 계정 | 전용 app role: USAGE + SELECT/INSERT/UPDATE만. schema 생성 계정과 분리. |
| 연결 문자열 | pooler의 app-role URL을 server-only `TRAVEL_LOG_DATABASE_URL`로 보관. owner/admin URL을 runtime에 넣지 않음. migration URL은 Vercel에 넣지 않음. |
| 자료 | 테스트 DB의 합성 여행·메모·PNG만. 기존 Notion/Meal Note/Place Notes 자료 복사 안 함. |
| 파일 | 초기 BYTEA 비공개 보관, 파일당3MiB·기록당8개. 외부 공개 URL 없음. |
| 배포 | 승인된 별도 Preview 배포로 검증. 운영 주소의 Quick Log는 OFF 유지. |

Vercel 설치는 새 Neon 계정/자원과 DB 연결 변수를 만들 수 있다. 기본 연결 화면은 Production도 선택되어 있으므로 **Preview만 명시적으로 선택**한다. 추가 기능과 자동 branch 생성은 이번 검증에서 켜지 않는다. 자동 주입된 기본 owner 자격 증명은 제한된 runtime 역할을 대신하지 못한다. [공식 Vercel 연동 절차](https://neon.com/docs/guides/vercel-managed-integration), [Marketplace](https://vercel.com/marketplace/neon), [지원 지역](https://neon.com/docs/introduction/regions).

## 용량·백업 판단

다음은 서비스 한도가 아닌 설계용 계산이다.

- 평균2MiB 사진100개 = 약200MiB 원본. 메모·JSON·인덱스·DB 내부 저장 공간과 복구 이력을 더 사용한다.
- 최댓값24MiB(8×3MiB) 첨부를 가진 기록40건만으로 원본 약960MiB다. 따라서 1GB 무료 DB를 사진 장기 보관소로 약속하면 안 된다.
- Preview는 합성 자료·소량 첨부로만 검증하고 사용량을 확인한다. 용량이 늘어나면 원본을 자동 삭제하거나 압축 덮어쓰기하지 않는다. 실제 사진 운영 전 비공개 Object Storage 분리와 보존 정책을 승인받는다.
- 브라우저 암호화 백업은 기기 복구용이다. DB 전체 재해 복구를 대신하지 않는다. 짧은 무료 복원창만 믿지 않고 공급자 백업 정책과 DB 복원 리허설을 운영 전 확인한다.

## 승인 범위 제안

다음 한 단계만 승인받으면 진행할 수 있도록 코드를 준비했다.

> Neon Free Preview 전용 DB 1개 생성 → 전용 schema/제한 역할 설정 → Preview 전용 연결 → 합성 자료로 로그인·수집·첨부·재조회·실패 재시도 검증.

요금/기능/지역이 제안과 다르면 중단하고 다시 확인한다. 유료 전환, 실데이터 이관, 기존 Notion 권한 확대, 운영 활성화는 이 승인에 포함하지 않는다.

구현·기술 검증: [PostgreSQL 연결 준비](QUICK_LOG_POSTGRES_SETUP.md). 전체262 테스트 및 로컬 PostgreSQL 브라우저27 통과. 실제 공급자 연결·역할 권한·TLS·클라우드 복구는 아직 검증하지 않았다.
