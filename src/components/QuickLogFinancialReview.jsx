import { FINANCIAL_KINDS, reviewLogFinance } from '../quickLogFinancial.js';

const format = (minor, currency) => minor === null ? '집계 범위 초과 · 확인 필요' : new Intl.NumberFormat('ko-KR', { style: 'currency', currency }).format(minor / (['KRW', 'JPY'].includes(currency) ? 1 : 100));
export default function QuickLogFinancialReview({ rows, tripId }) {
  const report = reviewLogFinance(rows, tripId);
  return <details className="quick-financial-review"><summary>거래·환불 검토 ({report.entries.length}건)</summary>
    <p>Inbox의 사용자 확인 자료만 계산한 미리보기입니다. 기존 지출 통계·카드 예산에는 반영하지 않습니다. 확인 필요 {report.unresolvedCount}건은 합계에서 제외합니다.</p>
    {!tripId && <p>여행을 선택해 주세요.</p>}
    {report.totals.map(t => <p key={t.currency}><strong>{t.currency}</strong> 결제 {format(t.paidMinor, t.currency)} · 환불 {format(t.refundMinor, t.currency)} · 순액 {format(t.netMinor, t.currency)}</p>)}
    <ul>{report.entries.map(e => <li key={e.captureId}><strong>{FINANCIAL_KINDS[e.kind] || '거래 구분 미확인'}</strong> · {e.transactionId || '거래 근거 미확인'}
      <p>{e.issues.length ? e.issues.join(' · ') : e.state === 'duplicate_evidence' ? '동일 거래 증빙 · 중복 합산 제외' : e.state === 'excluded' ? '실지출 합산 제외' : `검토 순액 ${format(e.contributionMinor, e.currency)}`}</p></li>)}</ul>
  </details>;
}
