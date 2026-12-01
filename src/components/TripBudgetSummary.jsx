import { tripBudgetValue } from '../tripBudget.js';
import { calculateExpenseStatistics } from '../expenseStatistics.js';

export default function TripBudgetSummary({ data }) {
  const stats = calculateExpenseStatistics(data.sections.expenses, tripBudgetValue(data.trip, data.sections.budgets));
  const money = value => value === null ? '—' : `₩${value.toLocaleString('ko-KR')}`;
  return <><dl className="travel-kpis journey-budget-summary">
    <div><dt>총예산</dt><dd>{stats.budget === null ? '미설정' : money(stats.budget)}</dd></div>
    <div><dt>총지출</dt><dd>{money(stats.total)}</dd></div>
    <div><dt>잔여예산</dt><dd className={stats.remaining < 0 ? 'travel-error-text' : undefined}>{money(stats.remaining)}</dd></div>
  </dl><p className="journey-budget-note">결제완료 지출·환불 기준 · 지출 통계와 동일한 원화 집계{stats.budget === null ? ' · 예산을 설정하면 잔여액을 표시합니다.' : ''}
    {stats.missingAmount > 0 ? ` · 환산할 수 없는 ${stats.missingAmount}건 제외` : ''}</p></>;
}
