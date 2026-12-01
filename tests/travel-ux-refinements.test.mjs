import test from 'node:test';
import assert from 'node:assert/strict';
import { tripBudgetValue } from '../src/tripBudget.js';
import { calculateExpenseStatistics } from '../src/expenseStatistics.js';
import { lockTripEntry } from '../src/tripEntry.js';

test('shared budget meaning distinguishes missing rollup, explicit zero and overspend without changing net expenses', () => {
  const trip = total => ({ fields: { 총예산: total } });
  const expenses = [{ id: 'paid', fields: { '원화 확정액': 500 }, posting: { status: '결제완료', type: '지출' } },
    { id: 'refund', fields: { '원화 확정액': 100 }, posting: { status: '결제완료', type: '환불' } }];
  const missing = calculateExpenseStatistics(expenses, tripBudgetValue(trip(0), []));
  assert.equal(missing.budget, null); assert.equal(missing.total, 400); assert.equal(missing.remaining, null);
  const zero = calculateExpenseStatistics(expenses, tripBudgetValue(trip(0), [{ fields: { '예산 KRW': 0 } }]));
  assert.equal(zero.budget, 0); assert.equal(zero.total, 400); assert.equal(zero.remaining, -400); assert.equal(zero.usage, null);
  const over = calculateExpenseStatistics(expenses, tripBudgetValue(trip(300), []));
  assert.equal(over.remaining, -100); assert.equal(over.total, missing.total);
  for (const value of [null, undefined, NaN, -1, '300']) assert.equal(tripBudgetValue(trip(value)), null);
  assert.equal(calculateExpenseStatistics([], tripBudgetValue(trip(0), [{}])).remaining, null);
});

test('collection entry waits for a verified server relock and fails closed on unsuccessful or HTML responses', async () => {
  const calls = [];
  await lockTripEntry('trip-id', async (url, init) => { calls.push({ url, init }); return Response.json({ locked: true }); });
  assert.equal(calls[0].url, '/api/trips/trip-id');
  assert.equal(calls[0].init.method, 'DELETE');
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.equal(calls[0].init.cache, 'no-store');
  for (const response of [Response.json({ locked: false }), Response.json({ locked: true }, { status: 503 }), new Response('<html>fallback</html>', { headers: { 'content-type': 'text/html' } })]) {
    await assert.rejects(lockTripEntry('trip-id', async () => response), /PIN 재확인/);
  }
  await assert.rejects(lockTripEntry('trip-id', async () => { throw new Error('network'); }));
});
