import { digest } from './travel-log-store.js';
import { logError } from '../src/quickLogModel.js';

// Explicit worker contract. Not wired to live Notion or an unconfigured queue.
// Adapter mocks exercise the same durable operation ledger used by a future worker.
export async function applyLogPlan(store, owner, row, plan, adapter, { now = Date.now(), leaseMs = 60000 } = {}) {
  if (row.ownerId && row.ownerId !== owner || plan.sourceKey !== `TQL:${row.captureId}:${plan.target}`) throw logError('operation_scope_mismatch', 403);
  if (plan.state !== 'ready_for_adapter' || row.reviewState !== 'approved') throw logError('review_required', 409);
  const operationId = digest([row.captureId, plan.target, plan.sourceKey, row.revision, plan.intent]);
  const operation = await store.claimOperation(owner, { operationId, sourceKey: plan.sourceKey, claimToken: crypto.randomUUID() }, now, leaseMs);
  if (operation.state === 'verified') return operation;
  try {
    if (operation.mode === 'reconcile') {
      const matches = await adapter.find(plan.sourceKey);
      if (matches.length !== 1 || !await adapter.verify(matches[0], plan)) {
        return store.finishOperation(owner, { ...operation, state: 'reconcile_required' });
      }
      const done = { ...operation, state: 'verified', targetRecordId: matches[0].id, verifiedAt: new Date(now).toISOString() };
      return store.finishOperation(owner, done, { key: `${plan.target}:${plan.sourceKey}`, id: matches[0].id });
    }
    // Existing source mapping is always checked before a create.
    const mapped = await store.get('mapping', owner, `${plan.target}:${plan.sourceKey}`);
    const found = mapped ? [{ id: mapped.id }] : await adapter.find(plan.sourceKey);
    if (found.length > 1) throw logError('outcome_unknown', 409);
    const record = found[0] || await adapter.apply(plan);
    if (!record?.id || !await adapter.verify(record, plan)) throw logError('outcome_unknown', 409);
    const done = { ...operation, state: 'verified', targetRecordId: record.id, verifiedAt: new Date(now).toISOString() };
    return await store.finishOperation(owner, done, { key: `${plan.target}:${plan.sourceKey}`, id: record.id });
  } catch (error) {
    const safeToRetry = error.code === 'not_sent' || error.status === 429 && error.notCreated === true;
    const failed = { ...operation, state: safeToRetry ? 'retryable_error' : 'reconcile_required', error: safeToRetry ? 'not_sent' : 'outcome_unknown', nextRetryAt: now + 60000 };
    return store.finishOperation(owner, failed);
  }
}
export const logApplyState = operations => !operations.length ? 'not_started' : operations.every(o => o.state === 'verified') ? 'applied' : operations.some(o => o.state === 'verified') ? 'partial' : 'failed';
