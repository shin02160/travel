// Empty category rows produce a zero Notion rollup without setting a budget.
// Only an explicitly entered numeric zero counts as a zero budget.
export function tripBudgetValue(trip, rows = []) {
  const value = trip.fields.총예산;
  const configured = rows.some(row => Number.isFinite(row.fields?.['예산 KRW']) && row.fields['예산 KRW'] >= 0);
  return Number.isFinite(value) && value >= 0 && (value !== 0 || configured) ? value : null;
}
