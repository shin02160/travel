import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentBudgetState, updatePaymentBudgets, PAYMENT_BUDGET_PROPERTY } from '../server/payment-budgets.js';
import { emptyPaymentBudgets } from '../src/paymentBudgets.js';
const version = '2026-12-05T00:00:00.000Z', next = '2026-12-05T00:01:00.000Z';
const prop = value => ({ id: 'wallet-config', type: 'rich_text', rich_text: value ? [{ plain_text: JSON.stringify(value) }] : [] });
const budgets = { version: 1, cash: { CNY: 1000, MOP: 500 }, card: 500000 };
const trip = { id: '00000000-0000-4000-8000-000000000001', last_edited_time: version,
  properties: { [PAYMENT_BUDGET_PROPERTY]: prop(null), 총예산: { type: 'number', number: 900000 } } };
const req = body => ({ headers: { host: 'localhost', origin: 'http://localhost', 'content-type': 'application/json' }, body });
const context = fetcher => ({ token: 'fixture-notion-token', fetcher, signal: new AbortController().signal, behindVercel: false });

test('empty and invalid stored payment budgets are distinguished without modifying the original page', () => {
  const before = structuredClone(trip);
  assert.deepEqual(paymentBudgetState(trip).paymentBudgets, emptyPaymentBudgets());
  assert.equal(paymentBudgetState(trip).paymentBudgetEditable, true);
  assert.equal(paymentBudgetState({ ...trip, properties: {} }).paymentBudgetEditable, false);
  const invalid = { ...trip, properties: { [PAYMENT_BUDGET_PROPERTY]: { ...prop(null), rich_text: [{ plain_text: '{' }] } } };
  assert.equal(paymentBudgetState(invalid).paymentBudgetIssue, 'invalid_payment_budget_config');
  assert.equal(paymentBudgetState(invalid).paymentBudgets, null);
  assert.deepEqual(trip, before);
});

test('budget updates write only the dedicated trip property and return the refreshed revision', async () => {
  const calls = [];
  const saved = { ...trip, last_edited_time: next, properties: { ...trip.properties, [PAYMENT_BUDGET_PROPERTY]: prop(budgets) } };
  const result = await updatePaymentBudgets(req({ budgets, version }), trip, context(async (url, init) => {
    calls.push({ url, init }); return Response.json(saved);
  }));
  assert.equal(result[0], 200);
  assert.equal(result[1].paymentBudgetVersion, next);
  assert.deepEqual(result[1].paymentBudgets, budgets);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://api.notion.com/v1/pages/${trip.id}`);
  assert.equal(calls[0].init.method, 'PATCH');
  const properties = JSON.parse(calls[0].init.body).properties;
  assert.deepEqual(Object.keys(properties), ['wallet-config']);
  assert.deepEqual(JSON.parse(properties['wallet-config'].rich_text[0].text.content), budgets);
});

test('cross-origin, non-JSON, stale, malformed and unavailable updates never reach Notion', async () => {
  const never = () => assert.fail('invalid requests cannot write');
  const valid = req({ budgets, version });
  const send = (request = valid, page = trip) => updatePaymentBudgets(request, page, context(never));
  assert.equal((await send({ ...valid, headers: { ...valid.headers, origin: 'https://example.org' } }))[0], 403);
  assert.equal((await send({ ...valid, headers: { ...valid.headers, 'content-type': 'text/plain' } }))[0], 415);
  assert.equal((await send(req({ budgets, version: 'old' })))[0], 409);
  assert.equal((await send(req({ budgets: { ...budgets, card: -1 }, version })))[0], 400);
  assert.equal((await send(req({ budgets, version, fields: { 총예산: 1 } })))[0], 400);
  assert.equal((await send(valid, { ...trip, properties: {} }))[0], 409);
});

test('ambiguous writes are never retried or reported as saved', async () => {
  for (const mode of ['network', 'forbidden', 'partial']) {
    let writes = 0;
    const result = await updatePaymentBudgets(req({ budgets, version }), trip, context(async () => {
      writes++;
      if (mode === 'network') throw new Error('fixture outage');
      if (mode === 'forbidden') return new Response(null, { status: 403 });
      return Response.json({ id: trip.id, last_edited_time: next, properties: {} });
    }));
    assert.notEqual(result[0], 200);
    assert.equal(writes, 1);
    assert.equal(result[1].saved, undefined);
  }
});
