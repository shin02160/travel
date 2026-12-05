import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePaymentBudgets, emptyPaymentBudgets, validatePaymentBudgets } from '../src/paymentBudgets.js';
import { calculateExpenseStatistics } from '../src/expenseStatistics.js';
import { tripBudgetValue } from '../src/tripBudget.js';
const row = (id, method, currency, amount, posting = {}, extra = {}) => ({ id,
  fields: { 결제수단: method, 통화: currency, '현지 금액': amount, ...extra },
  posting: { status: '결제완료', type: '지출', ...posting } });
const config = { version: 1, cash: { CNY: 1000, MOP: 500, HKD: 0 }, card: 500000 };

test('cash wallets stay separate by currency and card spending uses confirmed KRW before estimates', () => {
  const rows = [row('cny', '현금', 'CNY', 120), row('mop', '현금', 'MOP', 80),
    row('card', '카드', 'CNY', 100, { rate: 200 }, { '원화 확정액': 50000 })];
  const before = structuredClone({ rows, config });
  const result = calculatePaymentBudgets(rows, config);
  assert.deepEqual(result.cash.map(item => [item.currency, item.budget, item.spent, item.remaining]), [
    ['CNY', 1000, 120, 880], ['MOP', 500, 80, 420], ['HKD', 0, 0, 0],
  ]);
  assert.equal(result.card.remaining, 450000);
  assert.equal(result.card.estimated, 0);
  assert.deepEqual({ rows, config }, before);
});

test('completed expenses, refunds, duplicate rows and cancellations reconcile without rewriting the budget', () => {
  const spent = row('spent', '현금', 'CNY', 120);
  const result = calculatePaymentBudgets([spent, spent, row('refund', '현금', 'CNY', 20, { type: '환불' }),
    row('negative', '현금', 'CNY', -10), row('pending', '현금', 'CNY', 900, { status: '예정' }),
    row('cancel', '현금', 'CNY', 900, { status: '취소' }), row('kind', '현금', 'CNY', 900, { type: '기타' })], config);
  assert.equal(result.cash.find(item => item.currency === 'CNY').spent, 90);
  assert.equal(result.cash.find(item => item.currency === 'CNY').remaining, 910);
  assert.equal(result.cash.find(item => item.currency === 'CNY').count, 3);
  assert.equal(config.cash.CNY, 1000);
});

test('minor-unit cash arithmetic is exact and overspending and net refunds remain visible', () => {
  const value = { version: 1, cash: { CNY: 0.3, JPY: 10 }, card: 0 };
  const result = calculatePaymentBudgets([row('one', '현금', 'CNY', 0.1), row('two', '현금', 'CNY', 0.2),
    row('yen', '현금', 'JPY', 15), row('refund', '카드', 'KRW', 100, { type: '환불' })], value);
  assert.equal(result.cash.find(item => item.currency === 'CNY').remaining, 0);
  assert.equal(result.cash.find(item => item.currency === 'JPY').remaining, -5);
  assert.equal(result.card.remaining, 100);
});

test('missing cash amounts or currencies never produce a falsely complete remaining balance', () => {
  const result = calculatePaymentBudgets([row('amount', '현금', 'CNY', null), row('currency', '현금', null, 100),
    row('card', '카드', 'CNY', 10), row('mobile', '알리페이', 'CNY', 10), row('unknown', null, 'KRW', 5000)], config);
  assert.equal(result.cash.find(item => item.currency === 'CNY').remaining, null);
  assert.equal(result.cash.find(item => item.currency === 'MOP').remaining, null);
  assert.equal(result.missingCurrency, 1);
  assert.equal(result.card.missing, 1);
  assert.equal(result.card.remaining, null);
  assert.deepEqual(result.otherMethods, [{ method: '알리페이', count: 1 }, { method: '결제수단 미입력', count: 1 }]);
});

test('card estimates and refunds use exactly the statistics conversion while cash keeps original units', () => {
  const rows = [row('one', '카드', 'CNY', 10, { rate: 200 }), row('refund', '카드', 'CNY', 2, { rate: 200, type: '환불' }),
    row('won', '카드', 'KRW', 500), row('pending', '카드', 'KRW', 5000, { status: '예정' })];
  const result = calculatePaymentBudgets(rows, config);
  assert.equal(result.card.spent, 2100);
  assert.equal(result.card.spent, calculateExpenseStatistics(rows, null).total);
  assert.equal(result.card.estimated, 2);
});

test('unconfigured budgets, explicit zero and legacy category totals stay distinct', () => {
  assert.equal(calculatePaymentBudgets([], emptyPaymentBudgets()).card.remaining, null);
  assert.equal(calculatePaymentBudgets([], { version: 1, cash: {}, card: 0 }).card.remaining, 0);
  const result = calculatePaymentBudgets([row('unconfigured', '현금', 'USD', 10)], emptyPaymentBudgets());
  assert.equal(result.cash[0].budget, null);
  assert.equal(result.cash[0].spent, 10);
  const trip = { fields: { 총예산: 900000 } }, budgets = [{ id: 'category' }];
  const before = tripBudgetValue(trip, budgets);
  calculatePaymentBudgets([], config);
  assert.equal(tripBudgetValue(trip, budgets), before);
  assert.equal(before, 900000);
});

test('configuration validation prevents bad precision, negative funds, unsupported currencies and hidden keys', () => {
  assert.deepEqual(validatePaymentBudgets(config), config);
  for (const value of [null, [], {}, { ...config, card: -1 }, { ...config, card: 1.5 }, { ...config, card: '100' },
    { ...config, card: Infinity }, { ...config, cash: { CNY: 1.001 } }, { ...config, cash: { JPY: 0.1 } },
    { ...config, cash: { XXX: 100 } }, { ...config, cash: { CNY: null } }, { ...config, extra: 1 },
    JSON.parse('{"version":1,"cash":{"__proto__":100},"card":null}')]) assert.equal(validatePaymentBudgets(value), null);
});

test('all currencies remain visible with destination currencies first before any budget or spending exists', async () => {
  const { paymentCurrencyOrder, PAYMENT_CURRENCIES } = await import('../src/paymentBudgets.js');
  const order = paymentCurrencyOrder({ fields: { 여행지: '마카오 · 광저우' } });
  assert.deepEqual(order.slice(0, 3), ['CNY', 'MOP', 'HKD']);
  assert.deepEqual([...order].sort(), [...PAYMENT_CURRENCIES].sort());
  assert.equal(paymentCurrencyOrder({ cities: [{ countryCode: 'JP' }], fields: {} })[0], 'JPY');
  assert.equal(paymentCurrencyOrder({ cities: [{ countryCode: 'KR' }], fields: {} })[0], 'KRW');
  assert.equal(paymentCurrencyOrder({ fields: {} }).length, 6);
});

test('blank category rows do not turn an unset total into a false zero or negative balance', () => {
  const trip = { fields: { 총예산: 0 } };
  const blanks = Array.from({ length: 8 }, () => ({ fields: { '예산 KRW': null } }));
  assert.equal(tripBudgetValue(trip, blanks), null);
  assert.equal(tripBudgetValue(trip, [{ fields: { '예산 KRW': 0 } }]), 0);
  assert.equal(tripBudgetValue({ fields: { 총예산: 50000 } }, blanks), 50000);
});
