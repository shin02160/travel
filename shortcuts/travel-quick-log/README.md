# Travel Quick Log — unsigned iPhone PoC

이 파일들은 **배포용 완성 단축어가 아니다**. Python plist 생성/파싱과 액션 구조만 검증했다. 실제 iOS 서명·설치·실행을 확인하지 않았다. 재생성: `python scripts/build-quick-log-shortcuts.py`.

| 파일 | 동작 / 한계 |
|---|---|
| 여행 빠른 기록 PoC_unsigned.shortcut | 유형 선택 직후 시각과 새 captureId를 만든 뒤 JSON을 파일 앱에 먼저 저장한다. 네트워크 호출이 없다. 장소/여행 미분류이며 식사 세션 자동 연결은 없다. |
| 여행 기록 다시 보내기 PoC_unsigned.shortcut | 기존 JSON을 선택하고 같은 captureId를 Idempotency-Key로 재전송한다. 기기 토큰은 실행 때 입력하며 내장하지 않는다. 원본을 지우지 않는다. |
| 여행 기록 원본 보관 PoC_unsigned.shortcut | 공유 시트 원본을 파일 앱에 보관한다. Quick Log 자동 첨부 관계·업로드는 아직 없다. 웹앱의 사진/영수증 수집 경로를 사용한다. |

재전송 URL은 의도적으로 `https://APPROVED-PREVIEW-REQUIRED.invalid/api/travel-log/captures`이다. 운영 주소로 바꾸지 않았다. 별도 승인된 테스트 배포와 collect-only 토큰을 준비한 후 변경해야 한다.

파일 선택·저장 취소를 성공으로 판단하지 말고 파일 앱에서 원본을 확인한다. 오프라인 큐 파일은 iCloud 동기화 지연을 피하려면 기기 내 폴더를 명시적으로 선택한다. 이 PoC의 JSON은 웹 IndexedDB와 달리 암호화되지 않으므로 실제 민감자료 대신 합성 자료로 검증한다. 앱 가져오기는 텍스트 JSON만 지원하며 복수 binary 파일 자동 재전송은 미구현이다.

iPhone/macOS에서 신뢰할 수 있는 방법으로 서명 후 다음을 확인해야 한다: 저장 취소·권한 거부·비행기 모드·서버401/409/429·응답 유실·같은 파일 재전송·공유 복수 사진·앱 종료 복귀. 성공 여부는 HTTP 원문만으로 단정하지 말고 Inbox 수신과 첨부 complete를 확인한다. 모든 항목이 검증되기 전 홈 위젯/Siri/Watch 지원을 주장하지 않는다.

참조: [Apple Shortcuts 파일 작업](https://support.apple.com/en-asia/guide/shortcuts/apdaf74d75a5/ios), [공식 Cherri 액션 정의](https://github.com/electrikmilk/cherri/tree/main/actions). Cherri 컴파일러 실행이나 Apple 서명 서비스 호출은 수행하지 않았다.
