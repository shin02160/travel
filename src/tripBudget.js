// A zero rollup with no budget rows is the existing statistics policy for "not configured".
// Explicit zero budgets remain valid when the trip has budget records.
export function tripBudgetValue(trip, rows = []) {
  const value = trip.fields.총예산;
  return Number.isFinite(value) && value >= 0 && (value !== 0 || rows.length > 0) ? value : null;
}
