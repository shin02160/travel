import { formatRecordDateTime } from '../dateDisplay.js';
const won = value => value === null ? '—' : `₩${value.toLocaleString('ko-KR')}`;
export default function ExpenseLedgerSummary({ stats, scoped = false }) {
  return <section className="journey-ledger-summary" aria-label="지출 집계 요약">
    <div><p>{scoped ? '선택 통계 기간' : '여행 전체'} · 결제완료 지출·환불 기준</p><h3>원화로 집계된 지출</h3><strong>{won(stats.total)}</strong></div>
    <dl><div><dt>집계</dt><dd>{stats.includedIds.size}건</dd></div>{stats.missingAmount > 0 && <div><dt>환산 미집계</dt><dd>{stats.missingAmount}건</dd></div>}</dl>
    {stats.missingAmount > 0 && <p>환율·금액이 없는 {stats.missingAmount}건은 원화 합계에서 제외됩니다. 외화 원금은 각 내역에서 확인할 수 있습니다.</p>}
  </section>;
}

export function ExpenseAmount({ row, tripZone }) {
  const fields = row.fields;
  return <div className="journey-expense-amount">
    <span className="journey-expense-currency">{fields.통화 || '통화 미등록'}</span>
    <strong className="travel-number">{Number.isFinite(fields['현지 금액']) ? fields['현지 금액'].toLocaleString('ko-KR') : '금액 미등록'}</strong>
    <p>원화 확정액 {Number.isFinite(fields['원화 확정액']) ? `₩${fields['원화 확정액'].toLocaleString('ko-KR')}` : '미등록'}</p>
    <dl className="journey-expense-meta">{['결제일', '결제자', '결제수단'].filter(name => fields[name] !== null && fields[name] !== undefined && fields[name] !== '').map(name => <div key={name}><dt>{name}</dt><dd>{name === '결제일' ? formatRecordDateTime(fields[name], row, tripZone, name) : fields[name]}</dd></div>)}</dl>
  </div>;
}
