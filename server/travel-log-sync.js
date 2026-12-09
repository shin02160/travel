import { digest } from './travel-log-store.js';
import { logError } from '../src/quickLogModel.js';

// Explicit worker contract. Not wired to live Notion or an unconfigured queue.
// Adapter mocks exercise the same durable operation ledger used by a future worker.
export async function applyLogPlan(store, owner, row, plan, adapter, { now = Date.now(), leaseMs = 60000 } = {}) {
  if (row.ownerId && row.ownerId !== owner || plan.sourceKey !== `TQL:${row.captureId}:${plan.target}`) throw logError('operation_scope_mismatch', 403);
  if (plan.state !== 'ready_for_adapter' || row.reviewState !== 'approved') throw logError('review_required', 409);
  const operationId = digest([row.captureId, plan.target, plan.sourceKey, row.revision, plan.intent]);
  const existing = store.get('operation', owner, operationId);
  if (existing?.state === 'verified') return existing;
  if (existing?.state === 'reconcile_required' || existing?.state === 'running' && existing.leaseUntil <= now) {
    const matches = await adapter.find(plan.sourceKey);
    if (matches.length !== 1 || !await adapter.verify(matches[0], plan)) {
      store.put('operation', owner, operationId, { ...existing, state: 'reconcile_required' });
      return { state: 'reconcile_required', operationId };
    }
    const done = { ...existing, state: 'verified', targetRecordId: matches[0].id, verifiedAt: new Date(now).toISOString() };
    store.put('operation', owner, operationId, done); return done;
  }
  const operation = store.transaction(() => {
    const old = store.get('operation', owner, operationId);
    if (old?.state === 'running' && old.leaseUntil > now) throw logError('operation_busy', 409);
    if ((old?.attempts || 0) >= 3 || old?.nextRetryAt > now) throw logError('retry_later', 429);
    const entry = { operationId, sourceKey: plan.sourceKey, state: 'running', attempts: (old?.attempts || 0) + 1, leaseUntil: now + leaseMs };
    store.put('operation', owner, operationId, entry); return entry;
  });
  try {
    // Existing source mapping is always checked before a create.
    const mapped = store.get('mapping', owner, `${plan.target}:${plan.sourceKey}`);
    const found = mapped ? [{ id: mapped.id }] : await adapter.find(plan.sourceKey);
    if (found.length > 1) throw logError('outcome_unknown', 409);
    const record = found[0] || await adapter.apply(plan);
    if (!record?.id || !await adapter.verify(record, plan)) throw logError('outcome_unknown', 409);
    const done = { ...operation, state: 'verified', targetRecordId: record.id, verifiedAt: new Date(now).toISOString() };
    store.transaction(() => { store.put('mapping', owner, `${plan.target}:${plan.sourceKey}`, { id: record.id }); store.put('operation', owner, operationId, done); });
    return done;
  } catch (error) {
    const safeToRetry = error.code === 'not_sent' || error.status === 429 && error.notCreated === true;
    const failed = { ...operation, state: safeToRetry ? 'retryable_error' : 'reconcile_required', error: safeToRetry ? 'not_sent' : 'outcome_unknown', nextRetryAt: now + 60000 };
    store.put('operation', owner, operationId, failed); return failed;
  }
}
export const logApplyState = operations => !operations.length ? 'not_started' : operations.every(o => o.state === 'verified') ? 'applied' : operations.some(o => o.state === 'verified') ? 'partial' : 'failed';
