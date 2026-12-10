# 운영 배포 — 2026-12-10

- 대상: `nf-fromm-ac / travel`, production, Vite / Node24.
- 커밋: `64a20d416a215078bfb8d0015973c3b08acd92bc`.
- 소스: `codex/travel-quick-log-v1` GitHub 브랜치. main 병합 없음.
- 배포 ID: `dpl_EfFF6CVYGANq544W1EcxqWoqFf8Y`, **READY**, aliasError 없음.
- 운영 URL: https://travel-navy-omega.vercel.app/
- 배포 URL: https://travel-2ksuofq1k-nf-fromm-ac.vercel.app/
- Vercel build 완료 로그: 3초. 배포 직전 전체 테스트 251/251 통과.

## 활성화 범위

Quick Log 운영용 소유자 인증·영구 저장소·외부 쓰기 어댑터가 준비되지 않아 기존 기본 OFF 상태로 배포했다. 환경변수 생성/수정, 실제 Notion 데이터 수정, 새 서비스 도입, 권한 확대는 하지 않았다. 새 Quick Log/Inbox 화면은 운영 UI에 노출되지 않는다. 이번 배포는 해당 코드를 포함한 릴리스이며 기능 활성화 완료가 아니다.

## 운영 읽기 검증

| 경로 | 결과 |
|---|---|
| `/` | 200, 앱 shell 및 최신 JS asset 응답 |
| `/api/trips` | 200, 공개 여행 8건 |
| `/api/trips/4136d8c5-8de1-81f4-a070-e07878964af0` 무인증 | 401 `trip_pin_required` |
| `/api/travel-log/session` | 503 `travel_log_disabled`, 의도한 기본 OFF |
| 최신 JS | Quick Log lazy chunk 없음, 기능 OFF 빌드 |

배포별 production error/fatal runtime logs 조회(직전 10분)는 일치 로그 0건이었다. 설정된 drain은 없으며, 이 짧은 확인은 장시간 무오류나 전체 상세 화면 검증을 의미하지 않는다. PIN 로그인·기록 생성·수정 없이 검사했다.

후속 활성화에는 운영 인증/영구 저장/비공개 첨부/작업자 구현과 실기기 검증이 필요하다. 실패 시 직전 READY 배포 `dpl_9auifKyQrg8WuxabtXhJjDCppPPn`(커밋 `2df63368dec9eaf6bdc2610eeaa023ab104bcd13`)이 롤백 기준이다.
