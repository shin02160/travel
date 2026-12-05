import { readBody } from './auth-core.js';
import { validatePaymentBudgets, emptyPaymentBudgets } from '../src/paymentBudgets.js';

export const PAYMENT_BUDGET_PROPERTY = '결제수단별 예산';
export function paymentBudgetState(trip) {
  const prop = trip.properties[PAYMENT_BUDGET_PROPERTY];
  const available = prop?.type === 'rich_text' && typeof prop.id === 'string';
  const text = available && Array.isArray(prop.rich_text) ? prop.rich_text.map(part => part.plain_text ?? part.text?.content ?? '').join('') : '';
  let config = emptyPaymentBudgets(), issue = null;
  if (text) {
    try { config = validatePaymentBudgets(JSON.parse(text)); } catch { config = null; }
    if (!config) issue = 'invalid_payment_budget_config';
  }
  return { paymentBudgets: config, paymentBudgetIssue: issue,
    paymentBudgetEditable: available, paymentBudgetVersion: trip.last_edited_time ?? null };
}

export async function updatePaymentBudgets(req, trip, { token, fetcher, signal, behindVercel }) {
  const secure = behindVercel || Boolean(req.socket?.encrypted);
  if (!req.headers.host || req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host}`) return [403, { error: 'origin_mismatch' }];
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return [415, { error: 'expected_json' }];
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'budgets,version') return [400, { error: 'invalid_payment_budget_change' }];
  const config = validatePaymentBudgets(body.budgets);
  if (!config) return [400, { error: 'invalid_payment_budget_change' }];
  const state = paymentBudgetState(trip);
  if (!state.paymentBudgetEditable) return [409, { error: 'payment_budget_property_unavailable' }];
  if (state.paymentBudgetIssue) return [409, { error: 'invalid_payment_budget_config' }];
  if (!body.version || body.version !== trip.last_edited_time) return [409, { error: 'payment_budget_conflict' }];
  const prop = trip.properties[PAYMENT_BUDGET_PROPERTY];
  // Only the dedicated configuration property is mutable. Never edit totals,
  // expense rows, cash amounts or Notion's existing budget relations/rollups.
  let result;
  try {
    result = await fetcher(`https://api.notion.com/v1/pages/${trip.id}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-03-11', 'Content-Type': 'application/json' },
      body: JSON.stringify({ properties: { [prop.id]: { rich_text: [{ type: 'text', text: { content: JSON.stringify(config) } }] } } }), redirect: 'error', signal,
    });
  } catch { return [502, { error: 'payment_budget_save_unknown' }]; }
  // Never retry a write after a network error; re-read before the user tries again.
  if (!result.ok) return [result.status === 403 ? 503 : 502, { error: 'payment_budget_save_failed' }];
  const saved = await result.json().catch(() => null);
  if (saved?.id !== trip.id || typeof saved.last_edited_time !== 'string') return [502, { error: 'payment_budget_save_unknown' }];
  const savedState = paymentBudgetState(saved);
  if (!savedState.paymentBudgetEditable || savedState.paymentBudgetIssue || JSON.stringify(savedState.paymentBudgets) !== JSON.stringify(config)) return [502, { error: 'payment_budget_save_unknown' }];
  return [200, { saved: true, ...savedState }];
}
