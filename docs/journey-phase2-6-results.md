# My Travel Hub — Phase 2~6 구현·검증 결과

2026-12-01 (Asia/Seoul). 기준 커밋 `d8fb38d`(Phase 1), 작업 브랜치 `codex/journey-design-phase2-6`.

사용자의 후속 단계 진행 요청에 따라 기존 데이터로 가능한 Phase 2~5를 구현하고 Phase 6 자동 검증을 수행했다. 신규 DB·API·쓰기·사진 관계 연동은 추가하지 않았다. 원격 push/PR 및 Preview/Production 배포는 하지 않았다.

## 단계별 구현 결과

| 단계 | 이전 | 구현 |
|---|---|---|
| Phase 2 / G03 예약 | 공통 필드 카드 | 유형에 맞는 아이콘과 티켓형 구획, 이용일·현지 장소·숙소 주소 우선, 실제 주소 복사. 예약·결제 상태 별도 유지 |
| Phase 2 / G04 일정 | 전체 타임라인과 지도 날짜 선택 분리, 오늘은 타임라인만 | 공통 ItineraryWorkspace, 오늘/전체 일정의 지도 전환, 지도↔타임라인 선택일 유지, 타임라인의 실제 방문 번호, PC 목록 40%/지도 60%, 마커 선택 시 대응 목록 탐색 |
| Phase 3 / G05 준비 | 분류·제목 검색 | 완료/미완료/원본 상태 필터, 선택 가능한 미완료 우선 정렬과 원래 순서 복원, 매장·위치·추천품목·메모 검색, 동일 쇼핑 데이터의 목록/텍스트 컬렉션 전환 |
| Phase 3 / G07 가이드 | 날씨·옷차림·지역 정보 세로 배열 | 도시 컨텍스트와 날씨/옷차림 2단 요약, 지역 안내 별도 영역. 공통 컴포넌트로 여행별 실제 정보 유지 |
| Phase 4 / G06 지출 | 동일한 필드 카드, 내역에서는 합계 없음 | 명시적인 결제완료·환불 집계 요약, 통화→원금→원화 확정액→결제자/수단, PC 원장형 행, 통계 수치·조건 우선 배치와 대비를 높인 차트 팔레트 |
| Phase 4 / 예산·영수증 | 공통 카드 | 예산과 영수증의 표면·위계 구분, 원래 필드/관련 지출·처리 상태 유지. 실제 파일 링크 없는 항목에 가상 열기 버튼 없음 |
| Phase 5 / G08 기록 | 모든 여행에 동일 갤러리 | 완료 여행에만 종이 프레임의 다이어리, 원문 메모·실제 연결 사진·완료된 활동의 발자국. 예정/취소 여행은 기존 갤러리 유지 |
| Phase 6 | 기존 회귀 중심 | 132개 자동 회귀 + 132개 브라우저 검사, 77개 반응형 조합, PC·모바일 캡처 |

준비 상태는 읽기 전용이다. 미완료에는 완료·취소를 제외한 항목을 포함하며, 원래 순서는 API 배열 순서다. 완료 수/전체 수 진행률의 기존 집계는 변경하지 않았다. 미완료 정렬은 선택이며 기본 순서를 바꾸지 않는다.

## 데이터·기능 제약과 미구현 항목

- 예약 응답에 개별 출발/도착 공항·항공사·문서 파일이 독립 필드로 없으면 제목·장소·이용일만 사용한다. 제목에서 가짜 항공 코드/소요시간을 추론하거나 항공사 로고·티켓 보기 버튼을 만들지 않았다.
- 쇼핑 응답에는 사진/맛집 별도 DB가 없다. 텍스트 컬렉션으로 구현했다. 신규 맛집·좋아요·매장 재고 조회는 추가하지 않았다.
- 가족 인원·동행자 그룹 필드가 없으므로 인원/가족별 일정을 생성하지 않았다. 상하이 전용 하드코딩 없이 같은 개요·예약·일정·정보 컴포넌트를 사용한다.
- 사진 자체의 날짜/장소/설명만 표시한다. 일정과 사진의 새로운 관계를 만들지 않았다. 실제 진행상태가 완료인 활동만 방문 발자국으로 표시하며, 혼합 상태 그룹의 시간에도 완료된 활동만 포함한다. AI 후기/감상/방문 인증을 생성하지 않았다.
- 실제 길찾기 API나 좌표계 변환은 추가하지 않았다. 연결선은 기존 WGS84 좌표의 방문 순서 점선이며 실제 이동 경로가 아니다.
- 기존 예산·환산·정산 집계 코드와 서버 API/PIN/DB는 변경하지 않았다. 신규 운영 환경변수나 패키지 설치는 필요 없다.

## 변경 파일·컴포넌트

| 파일 | 책임 |
|---|---|
| src/components/BookingSummary.jsx | 실제 예약 유형·이용일·주소 요약 |
| src/components/ItineraryWorkspace.jsx | 공통 날짜 선택 및 타임라인/지도 전환·실패 경계 |
| src/components/TodayDashboard.jsx | 선택한 날짜/오늘 구분, 오늘 지도 보기 연결 |
| src/components/ScheduleTimeline.jsx | 지도와 같은 모델의 방문 번호 표시 |
| src/components/ScheduleRouteMap.jsx | 간결한 방문 카드·펼침 상세, 마커 선택 시 목록 탐색, 고정 일자 모드 |
| src/components/RouteCanvas.jsx | 반응형 리사이즈 후 모든 지점을 다시 화면에 맞춤 |
| src/components/EssentialsControls.jsx | 상태·정렬·목록/컬렉션 컨트롤 |
| src/essentialsPresentation.js | 불변 필터·안정 정렬·매장 검색·완료 활동 투영 |
| src/components/RecordFilters.jsx | 적용 상태 표시·초기화 |
| src/components/RecordCard.jsx, src/recordPresentation.js | 도메인 요약 슬롯, 원문 상세 보존 |
| src/components/ExpenseLedgerSummary.jsx | 원화 집계 범위 및 내역 금액/결제 정보 |
| src/components/ExpenseStatistics.jsx | 차트 팔레트, 원래 집계·기간·드릴다운 유지 |
| src/components/DestinationInfoTab.jsx | 도시 컨텍스트·날씨/옷차림 배치 |
| src/components/JourneyMemories.jsx | 완료 여행 다이어리·발자국과 기존 갤러리 |
| src/components/JourneyManagement.css | G03~G08 반응형 레이아웃·타이포·위계 |
| src/components/NotionTravel.jsx | 화면 연결, 원장 요약, 필터·선택 저장 |
| src/tripViewState.js | 여행별 상태/정렬/오늘 지도/쇼핑 보기 검증·복원 |
| tests/journey-management.test.mjs | 새 필터·지점 검색·완료 기록·저장 격리 테스트 4건 |
| tests/record-presentation.test.mjs | 승인된 도메인별 요약 범위로 기존 3필드 제한 갱신, 원문 복원 검증 유지 |
| qa/journey-management.playwright.mjs | 격리된 fixture·브라우저 회귀·화면 캡처 |
| scripts/journey-phase1-qa.mjs | QA 전용 Vite 캐시·루프백 포트 분리 |

다른 프로젝트와 기존 미추적 사용자 파일은 변경하지 않았다. `.playwright-cli/`는 검증 도구가 생성한 로컬 로그이며 제품 변경에 포함하지 않는다.

## 검증 결과

- `npm test`: **132/132 PASS**. 기준 128개 + 신규 4개. 서버 인증/PIN·만료·교차 여행 격리·Notion 읽기·일정 그룹/순서/시각·표시 순서·외화/환불/정산 회귀 포함.
- `npm run lint`, `npm run build`, `git diff --check`: PASS.
- Chromium 브라우저 검사 **132개 PASS**, uncaught pageerror **0개**.
- 320/375/390/430/768/1024/1440px × 홈·개요·예약·오늘·체크리스트·쇼핑·예산·지출·영수증·정보·완료 사진 = **77조합**의 본문 가로 넘침 없음.
- 공개 목록·잠긴 상세·오답/정답 PIN, 기존 12개 탭 직접 진입, URL 선택 날짜, 검색/펼침/그룹·필터·정렬 저장 복원 확인.
- 마커→목록, 목록→마커, 지도/타임라인의 선택 날짜 공유 및 새로고침 복원 확인.
- 타일 503 시 방문 목록 유지, 타임라인 복귀 성공. 지도 크기 변경 시 지점 재맞춤 추가.
- 전체 지출 14,000원 = 5,000 + 10,000 - 1,000, 환율 없는 CNY 1건 제외. 결제일 2026-12-01 기간은 4,000원. 식비 드릴다운 2건 및 범위 해제 후 4건 복원 확인. 이 숫자는 QA fixture 값이며 제품에 포함되지 않는다.
- 갤러리 좌우 키·Escape 닫기·열기 버튼 포커스 복귀 확인. 메모는 원문이며 완료되지 않은 일정은 발자국에서 제외한다.

초기 지도 QA의 Vite 의존성 캐시 충돌은 QA 전용 캐시로 분리했다. 고의로 만든 HTTP 401/404/502/503은 실패 복구 검증이며 런타임 오류와 구분한다.

## 명세 QA TR-01~30

PASS는 표시된 자동 검증 범위의 통과다. 외부 실데이터·기기 확인이 없는 항목은 통과로 확대 해석하지 않는다.

| ID | 결과 | 증거/한계 |
|---|---|---|
| TR-01 | PASS | 공개 5개 QA 여행, 12개 직접 경로 |
| TR-02 | PASS | PIN UI + 서버 만료·여행 격리 회귀 |
| TR-03 | PASS | 원본 상태 유지·정렬/분류 회귀 |
| TR-04 | PASS | 기존 개요·준비 모델 재사용, 요약/상세 필드 보존 |
| TR-05 | PASS | 기존 11개 + photos 경로 유지 |
| TR-06 | PASS | 그룹·검색·펼침 복원, 기존 상태 정책 회귀 |
| TR-07 | PASS | URL 선택일 유지, 지도/타임라인 날짜 공유 및 복원 |
| TR-08 | PASS | 국내·해외·자정·DST 단위 회귀, 브리핑 정책 유지 |
| TR-09 | PASS | 기존 미정 시각/일정 그룹 회귀, 방문 번호 공통 모델 |
| TR-10 | PASS | 기존 예약 이용일/표시 순서 테스트·제목 검색 복원 |
| TR-11 | PARTIAL | 상세·실제 주소 복사 컨트롤 보존. 외부 문서와 OS별 클립보드 미검증 |
| TR-12 | PARTIAL | 좌표/미확인/기간 외·누락 구간 기존 회귀. 실제 지리 타일 현장 확인 안 함 |
| TR-13 | PASS | fixture 마커↔목록 선택·날짜 공유, 지도 실패 후 타임라인 복구 |
| TR-14 | PASS | 상태 필터·집계·미완료 정렬·원래 순서 복원, 쓰기 없음 |
| TR-15 | PARTIAL | 중국어 매장/지점 검색·장문·메모·사진 없는 컬렉션. 맛집 신규 연동 N/A |
| TR-16 | PASS | 사진 실패·빈 상태, 기존 갤러리 Photo 대체 표시 유지 |
| TR-17 | PASS | 기존 0/미설정/초과 집계 회귀 + 원장 합계 브라우저 검증 |
| TR-18 | PASS | 환불·원화확정·환율 없음·비용구분/정산 회귀 |
| TR-19 | PASS | 기간→카테고리 드릴다운→범위 해제 브라우저 검증 |
| TR-20 | PARTIAL | 실제 응답의 관련 지출·처리상태 유지, 외부 첨부 열기 미검증 |
| TR-21 | PARTIAL | 합성 가족여행 포함 공통 컴포넌트·상태 격리 회귀. 운영 Notion 여행 간 직접 비교 안 함 |
| TR-22 | PASS | 실제 응답 구조의 사진·원문만 표시, 완료 활동 투영 단위 테스트·UI 1건 확인 |
| TR-23 | PASS | 빈/오류·재시도, 타일 실패 복구, 기존 마지막 조회 시각 유지 |
| TR-24 | PASS | 77조합 가로 넘침 없음. PC 1440×900 / 모바일 390×844 캡처 |
| TR-25 | BLOCKED | iOS Safari/Chrome 및 Android Chrome 실기기 미확인 |
| TR-26 | PARTIAL | 44px 그룹·키보드·갤러리 Escape/포커스. 보조기술 전체 감사·소프트 키보드 미확인 |
| TR-27 | PARTIAL | Phase 1 공통 대비 유지, 차트에 수치 표/범례 및 키보드 제공. 전체 외부 지도/모든 상태의 대비 감사 아님 |
| TR-28 | PASS | C 예약·원장·일정, A 통계/가이드 위계, B 완료 기록으로 구분 |
| TR-29 | PASS | 서버·DB·인증·집계·다른 프로젝트 변경 없음, 신규 쓰기·배포 없음 |
| TR-30 | PASS | test 132/132, lint/build/diff 검사 |

## 실제 렌더링 화면 증적

경로: `C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b/journey-phase2-6/`

**격리된 합성 QA 데이터의 실제 렌더링이며 운영 Notion 스냅샷이 아니다. 지도 타일도 `QA tile · not a real map` 테스트 응답이다.** 따라서 지도 위 지리적 정확성과 운영 데이터 연결을 검증한 증거로 사용하지 않는다. 제품은 기존 OSM 타일 설정을 그대로 사용하며 이 mock은 QA 스크립트 안에만 있다.

| 화면 | PC | 모바일 |
|---|---|---|
| 예약 | bookings-pc.png | management-mobile.png |
| 동선 지도 | route-pc.png | route-mobile.png |
| 타임라인 | — | timeline-mobile.png |
| 체크리스트 | checklist-pc.png | checklist-mobile.png |
| 쇼핑 컬렉션 | shopping-pc.png | shopping-mobile.png |
| 지출 내역 | expenses-pc.png | expenses-mobile.png |
| 통계 | — | statistics-mobile.png |
| 여행지 정보 | info-pc.png | info-mobile.png |
| 예산/영수증 | budgets-pc.png / receipts-pc.png | 7개 너비 검증 |
| 완료 다이어리 | memories-pc.png | memories-mobile.png |

전체 페이지 캡처의 고정 메뉴 위치는 촬영 뷰포트의 하단이다. 실행 원문은 같은 폴더의 `browser-qa.txt`에 보관했다.

재현: PowerShell에서 `$env:JOURNEY_QA_PORT='5186'; node scripts/journey-phase1-qa.mjs`, 별도 playwright-cli 세션으로 `http://127.0.0.1:5186` open 후 `run-code --filename=qa/journey-management.playwright.mjs`. 이 서버는 `.env`/운영 API를 사용하지 않는다. 테스트 스크립트의 로컬 증적 경로는 다른 PC에서 조정해야 한다.

## 남은 확인

1. 운영의 유효한 읽기 전용 Notion 응답으로 여행별 실제 정보·사진·장문 비교. 이번 작업은 원본 데이터나 운영 설정을 변경하지 않았다.
2. iOS/Android 실기기의 safe area·회전·소프트 키보드·확대·클립보드 검증.
3. 독립적인 항공 출도착 필드, 맛집 DB, 사진-방문 관계, 후기 등이 필요하면 기존 DB 계약과 읽기 연동을 별도 설계한다. 현재 화면이 이를 지원하는 것처럼 표시하지 않는다.
4. 화면 검토 후 별도 배포 요청에 따라 원격 공유·PR·배포를 진행할 수 있다. 현재는 로컬 브랜치 변경만 완료했다.
