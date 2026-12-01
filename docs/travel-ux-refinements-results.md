# UI/UX 개선 및 목록 진입 PIN 재확인

2026-12-01 (Asia/Seoul). 기준 `047a3d6`, 작업 브랜치 `codex/travel-ux-refinements-pin-entry`.

요청한 5개 개선과 대표 여행 진입의 PIN 재확인을 구현했다. 원격 push·PR 생성·운영 배포는 수행하지 않았다.

## PIN 현상 확인과 변경

- 운영 광저우 상세 API에 쿠키 없이 새 요청을 보내 `401 trip_pin_required`, `hasTrip:false`, `Cache-Control: private, no-store`를 확인했다. 비인증 상태의 상세 노출은 확인되지 않았다.
- 기존 코드는 유효한 여행별 서명 쿠키가 있으면 30분 동안 재입력 없이 상세를 조회한다. 대표 여행 버튼과 일반 목록 카드가 같은 조회 흐름을 사용하고 있었다.
- 이제 **공개 목록에서 대표 버튼 또는 카드를 선택할 때마다** `DELETE /api/trips/:tripId`로 해당 브라우저의 여행 쿠키를 지운 뒤 상세로 이동한다. 목록에서 인증된 여행을 다시 선택해도 PIN을 입력해야 한다.
- 재잠금 요청이 실패하거나 HTML/잘못된 응답이 오면 상세로 이동하지 않는다. 오류를 표시하며 공개 목록에 머문다.
- DELETE는 선택 여행의 정확한 쿠키 Path만 지우며 HttpOnly·SameSite=Strict·Production Secure를 유지한다. 동일 Origin만 허용하고 목록·사진 등 하위 리소스의 DELETE는 허용하지 않는다. Notion/Redis를 읽거나 원본 데이터를 변경하지 않는다.
- 여행 안의 탭 이동·새로고침은 기존 인증을 유지한다. 직접 URL로 접근할 때의 기존 유효 세션 정책과 30분 만료, PIN 횟수 제한·차단·서명 검증은 유지한다. 전역 토큰 폐기나 다른 기기의 로그아웃 기능을 추가한 것이 아니다.

## 개선 결과

| 요청 | 구현 |
|---|---|
| 예산 표시 통일 | `tripBudgetValue`와 공통 `TripBudgetSummary` 사용. 예산 레코드 없는 0원 rollup은 미설정, 명시적인 0원 예산은 유효값으로 구분. 개요·예산 탭·통계가 동일한 결제완료 지출/환불 기준 사용 |
| 0원·초과·기간 구분 | 실제 0원 예산에서도 지출이 있으면 음수 잔여액 표시. 0으로 나누는 사용률은 표시하지 않음. 기간 필터가 있으면 `예산 − 선택 기간 지출`로 표시하여 전체 잔여 예산과 구분 |
| 모바일 밀도 | 관리 헤더·집계 요약 축소, 검색/필터 기본 접기. 접어도 적용 조건·결과 수 표시. 홈 대표 여행을 목록에서 중복 렌더하지 않고 다른 여행 접근을 앞당김. 사진 없는 컬렉션의 큰 빈 프레임 축소 |
| 메뉴 발견성 | 선택한 하위 메뉴를 수평 영역 안으로 자동 노출. 모바일/태블릿 전체 메뉴 버튼으로 기존 12개 메뉴 접근. 선택 후 닫기·선택 메뉴 포커스 복귀·Escape 지원 |
| 개요 중복 | 헤더에 있는 여행지·기간·상태 카드와 중복 예약 목록 제거. 이동·숙소에 예약 접근을 통합. 빈 숙소/교통 안내를 한 줄로 축소, 체크리스트는 진행 요약으로 유지. 일자별 2곳 이후 `나머지 N곳 보기` 표시 |
| 기록 탐색 | 사진/발자국/원문 메모 바로가기. URL을 바꾸지 않고 해당 영역으로 스크롤·포커스 이동. PC 사진과 발자국 병렬 배치. 개요 사진은 선택한 사진의 라이트박스를 바로 열고 닫으면 원래 썸네일로 포커스 복귀 |

원화 집계 대상·환불·환산 로직은 기존 함수를 재사용한다. DB 스키마·Notion 원본·일정 순서·예약 순서·필터 조건·사진 관계는 변경하지 않았다. 신규 패키지·운영 환경변수는 없다.

## 검증

- `npm test`: **135/135 PASS**. 기존 132개 + 예산/PIN 재잠금 관련 3개 추가.
- `npm run lint`, `npm run build`, `git diff --check`: PASS.
- 격리된 Chromium 브라우저 검사: **151개 PASS**, uncaught pageerror **0개**.
- 320/375/390/430/768/1024/1440px의 기존 77개 화면 조합에서 본문 가로 넘침 없음.
- 기존 12개 URL·선택 날짜·그룹 기억·검색/펼침/정렬·지도 선택·통계 드릴다운·갤러리 키보드/포커스 회귀 유지.
- HttpOnly 쿠키를 기존 서버와 같은 여행별 Path로 미리 심고 목록 진입 후 제거됨을 확인. 대표 버튼도 인증된 방문 이후 PIN 재입력, 재잠금 503 시 상세 미노출 확인.
- 서버 테스트는 쿠키 Path·보안 속성·Origin 거절·허용 메서드·Notion/Redis 무호출을 검증한다. 서명·여행 격리·만료·자동 PIN 기존 회귀도 통과했다.
- 미설정 예산은 개요/통계 모두 미설정·잔여 `—`, 명시적 0원과 초과 예산은 일관된 음수 잔여액을 확인했다. 기간 집계는 별도 범위로 명시한다.
- 기록 바로가기 URL 유지·포커스 이동, 선택한 두 번째 개요 사진의 정확한 라이트박스·썸네일 포커스 복귀, 누락 요약 수 표시를 확인했다.

390×844 QA 화면에서 첫 다른 여행 카드 상단 530px, 제목 769px, 첫 지출 카드 상단 644px였다. 기존 운영 검토의 실측(여행 제목 1,176px/지출 제목 1,045px)과 입력 데이터가 다르므로 동일 데이터 전후 성능 수치로 해석하지 않는다. 새 화면에서 주요 항목이 초기 뷰포트 안에 들어오는지는 별도로 검사했다.

## 증적 및 재현

경로: `C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b/travel-ux-refinements/`

- compact-home-mobile.png / compact-expenses-mobile.png
- planned-mobile.png / completed-mobile.png / memories-mobile.png
- bookings-pc.png / route-pc.png / shopping-pc.png / expenses-pc.png / memories-pc.png
- browser-qa.txt: 151개 검사 원문

화면은 **합성 QA 데이터의 실제 렌더링**이며 운영 Notion 캡처가 아니다. QA 지도 타일도 테스트 응답이다. 실제 지리·운영 상세·iOS/Android 실기기 검증을 대체하지 않는다.

재현: 루프백 QA 서버를 5186 포트로 실행하고, 별도 playwright-cli 세션에서 `qa/travel-ux-refinements.playwright.mjs`를 실행한다. 이 스크립트는 기존 단계별 fixture를 확장한 현재 버전의 회귀 진입점이다. 이전 단계의 고정 카드 수·항상 펼친 필터를 가정한 QA 스크립트와 구분한다.

## 변경 파일

- 서버: `server/trip-pin.js`, `server/notion-trips.js` — 선택 여행의 현재 브라우저 쿠키를 지우는 재잠금 응답.
- 모델: `src/tripBudget.js`, `src/tripEntry.js`, `src/expenseStatistics.js` — 예산 의미·0원 잔여액·검증된 진입 처리.
- 공통 UI: `TripBudgetSummary.jsx`, `CollapsibleFilters.jsx`, `JourneyRefinements.css`, `TravelNavigation.jsx`.
- 화면: `NotionTravel.jsx`, `JourneyCollection.jsx`, `JourneyCover.jsx`, `JourneyHero.jsx`, `ExpenseLedgerSummary.jsx`, `ExpenseStatistics.jsx`, `JourneyMemories.jsx`, `TravelGallery.jsx`.
- 검증: `tests/notion-trips.test.mjs`, `tests/travel-ux-refinements.test.mjs`, `qa/travel-ux-refinements.playwright.mjs`.

## 배포 및 남은 확인

현재는 로컬 변경만 검증했다. 배포 요청이 오면 API와 프런트엔드를 함께 배포해야 한다. 구버전 서버는 새로운 DELETE 진입 요청을 지원하지 않으므로 정적 파일만 따로 교체하지 않는다. 운영 원본 데이터·실기기 확대/회전/키보드 검증은 별도 확인 항목이다.
