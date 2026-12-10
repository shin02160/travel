import { logError } from '../src/quickLogModel.js';
export function claimLogOperation(old, seed, now, leaseMs) {
  if (old?.state === 'verified') return old;
  if (old?.state === 'running' && old.leaseUntil > now) throw logError('operation_busy', 409);
  const reconcile = old?.state === 'reconcile_required' || old?.state === 'running';
  if (!reconcile && ((old?.attempts || 0) >= 3 || old?.nextRetryAt > now)) throw logError('retry_later', 429);
  return { ...old, ...seed, state: 'running', mode: reconcile ? 'reconcile' : 'apply', attempts: (old?.attempts || 0) + (reconcile ? 0 : 1), leaseUntil: now + leaseMs };
}
