import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { newCapture } from '../src/quickLogModel.js';
import { reviewLogFinance } from '../src/quickLogFinancial.js';
import { planLogTargets } from '../src/quickLogIntegration.js';

const trip = randomUUID(), other = randomUUID();
const evidence = value => ({ value, confidenceStatus: 'confirmed', evidenceType: 'user' });
const record = (kind, amount, id, extra = {}) => ({ ...newCapture({ type: 'receipt', tripId: trip }, new Date('2026-12-09T01:00:00Z'), 'Asia/Seoul'),
  reviewState: 'needs_review', attachments: [], fieldEvidence: Object.fromEntries(Object.entries({ financialKind: kind, amount, currency: 'CNY', transactionId: id, ...extra }).map(([k, v]) => [k, evidence(v)])) });

test('TQL-022/023: order excluded, linked payment uses actual amount and keeps original evidence', () => {
  const order = record('order', '247', 'order-1');
  const payment = record('payment', '244', 'payment-1', { orderCaptureId: order.captureId, paidKrw: 48097, paymentChannel: 'Alipay', fundingMethod: 'card' });
  const rows = [order, payment], before = structuredClone(rows);
  const report = reviewLogFinance(rows, trip);
  assert.deepEqual(report.totals, [{ currency: 'CNY', paidMinor: 24400, refundMinor: 0, netMinor: 24400 }]);
  assert.equal(report.entries[0].state, 'excluded');
  const planned = planLogTargets(payment, ['expense'], rows).plans[0];
  assert.equal(planned.state, 'ready_for_adapter'); assert.equal(planned.projection.paidKrw, 48097);
  assert.equal(planLogTargets(order, ['expense'], rows).plans[0].state, 'needs_review');
  assert.deepEqual(rows, before);
});
test('TQL-024/025: same transaction evidence counted once, repeated price kept distinct; mixed currency never combined', () => {
  const a = record('payment', '100', 'transaction-a'), b = { ...structuredClone(a), captureId: randomUUID() }, c = record('payment', '100', 'transaction-b');
  const fx = record('transfer', '200', 'atm');
  const krw = record('payment', '5000', 'transaction-c', { currency: 'KRW' });
  const report = reviewLogFinance([a, b, c, fx, krw], trip);
  assert.equal(report.entries.filter(e => e.state === 'duplicate_evidence').length, 1);
  assert.equal(report.totals.find(t => t.currency === 'CNY').netMinor, 20000);
  assert.equal(report.totals.find(t => t.currency === 'KRW').netMinor, 5000);
  assert.equal(report.applied, false);
});
test('TQL-030: partial refunds require scoped original, are signed once and cannot exceed original total', () => {
  const paid = record('payment', '100', 'paid');
  const r1 = record('refund', '20', 'refund-1', { originalCaptureId: paid.captureId });
  const r2 = record('refund', '30', 'refund-2', { originalCaptureId: paid.captureId });
  const report = reviewLogFinance([paid, r1, r2], trip);
  assert.deepEqual(report.totals, [{ currency: 'CNY', paidMinor: 10000, refundMinor: 5000, netMinor: 5000 }]);
  assert.equal(planLogTargets(r1, ['expense'], [paid, r1]).plans[0].projection.contributionMinor, -2000);
  const tooMuch = record('refund', '90', 'refund-3', { originalCaptureId: paid.captureId });
  const exceeded = reviewLogFinance([paid, r1, tooMuch], trip);
  assert.equal(exceeded.totals[0].netMinor, 10000);
  assert.equal(exceeded.entries.filter(e => e.kind === 'refund').every(e => e.issues.some(i => i.includes('초과'))), true);
  for (const invalid of [{ ...paid, tripId: other }, { ...paid, deletedAt: '2026-12-09' }]) {
    assert.equal(reviewLogFinance([invalid, r1], trip).entries.find(e => e.captureId === r1.captureId).state, 'needs_review');
  }
  const wrongCurrency = record('refund', '10', 'refund-4', { originalCaptureId: paid.captureId, currency: 'MOP' });
  assert.equal(reviewLogFinance([paid, wrongCurrency], trip).entries[1].state, 'needs_review');
});
test('TQL-025/030: conflicting transaction, missing kind, inferred amount, or incomplete original remain excluded from totals', () => {
  const paid = record('payment', '100', 'same-id'), conflict = record('payment', '200', 'same-id');
  const report = reviewLogFinance([paid, conflict], trip);
  assert.equal(report.totals.length, 0); assert.equal(report.unresolvedCount, 2);
  const unknown = record(null, '10', 'unknown');
  const inferred = record('payment', '10', 'inferred'); inferred.fieldEvidence.amount.confidenceStatus = 'estimated';
  const pending = record('payment', '10', 'pending'); pending.attachmentIds = [randomUUID()];
  const deferred = record('payment', '10', 'held'); deferred.reviewState = 'deferred';
  assert.equal(reviewLogFinance([unknown, inferred, pending, deferred], trip).totals.length, 0);
});
test('TQL-030: duplicated invalid refunds stay uncounted; aggregate overflow becomes unknown instead of imprecise number', () => {
  const paid = record('payment', '10', 'p');
  const refund = record('refund', '20', 'r', { originalCaptureId: paid.captureId });
  const duplicate = { ...structuredClone(refund), captureId: randomUUID() };
  const report = reviewLogFinance([paid, refund, duplicate], trip);
  assert.equal(report.totals[0].refundMinor, 0);
  assert.ok(report.entries.filter(e => e.kind === 'refund').every(e => e.state === 'needs_review'));
  const huge1 = record('payment', '90071992547409', 'huge1'), huge2 = record('payment', '90071992547409', 'huge2');
  assert.equal(reviewLogFinance([huge1, huge2], trip).totals[0].netMinor, null);
});
