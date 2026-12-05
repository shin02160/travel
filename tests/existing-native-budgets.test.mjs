import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeBudget } from '../server/native-budgets.js';
import { calculatePaymentBudgets, effectivePaymentBudgets, emptyPaymentBudgets, existingPaymentSources, nativeWallet, visibleCurrencyBudgets } from '../src/paymentBudgets.js';
const text = plain_text => ({ type: 'rich_text', rich_text: [{ plain_text }] });
const page = (title, note = '', krw = null) => ({ properties: { 예산항목: { type: 'title', title: [{ plain_text: title }] },
  메모: text(note), '예산 KRW': { type: 'number', number: krw } } });
const note = '충전 612 MOP, 원화 환산 99,976원. ATM 500 MOP는 충전액 중 인출분. 충전·출금만 기준: 현금 500 MOP, 외화잔액 112 MOP, 합계 612 MOP. 자금 이동이며 여행 지출 제외.';
const sources = [
  { id: 'hkd', title: '마카오 현지 예산 · 110 HKD', nativeBudget: nativeBudget(page('마카오 현지 예산 · 110 HKD')) },
  { id: 'mop', title: '마카오 현지 예산 · 트래블로그 612 MOP', nativeBudget: nativeBudget(page('마카오 현지 예산 · 트래블로그 612 MOP', note, 99976)) },
];
const trip = { fields: { 여행지: '마카오 · 광저우' } };
const expense = (id, currency, method, amount, status = '결제완료', type = '지출') => ({ id,
  fields: { 통화: currency, 결제수단: method, '현지 금액': amount }, posting: { status, type } });

test('reads explicit legacy HKD/MOP budgets without inventing a payment method, exchange rate or extra funds', () => {
  const before = structuredClone(sources);
  assert.deepEqual(sources[0].nativeBudget, { currency: 'HKD', amount: 110, cash: null, card: null, source: '예산항목' });
  assert.deepEqual(sources[1].nativeBudget, { currency: 'MOP', amount: 612, cash: 500, card: 112, source: '예산항목' });
  const totals = existingPaymentSources([...sources, sources[1]]);
  assert.equal(totals.find(item => item.currency === 'MOP').amount, 612);
  assert.equal(totals.some(item => item.currency === 'KRW'), false);
  assert.deepEqual(sources, before);
});

test('legacy parsing is conservative for ambiguous currencies, invalid numbers and unreconciled allocations', () => {
  assert.equal(nativeBudget(page('예산 110 HKD / 612 MOP', '', 99976)), null);
  assert.equal(nativeBudget(page('예산 1,00 HKD')), null);
  assert.equal(nativeBudget(page('예산 -110 HKD')), null);
  assert.equal(nativeBudget(page('식비', '대략 110 HKD')), null);
  assert.equal(nativeBudget(page('예산 0 HKD')).amount, 0);
  assert.equal(nativeBudget(page('식비', '', 1000)).currency, 'KRW');
  const mismatch = nativeBudget(page('트래블로그 예산 612 MOP', '현금 500 MOP, 외화잔액 200 MOP, 합계 612 MOP'));
  assert.equal(mismatch.cash, null);
  assert.equal(mismatch.card, null);
});

test('registered budgets are visible even when the newer per-trip JSON configuration is empty', () => {
  const rows = visibleCurrencyBudgets(trip, [], sources, emptyPaymentBudgets());
  assert.deepEqual(rows.map(item => [item.currency, item.budget, item.remaining]), [['MOP', 612, 612], ['HKD', 110, 110]]);
  assert.equal(rows.some(item => ['CNY', 'JPY', 'USD', 'KRW'].includes(item.currency)), false);
  const effective = effectivePaymentBudgets(sources, emptyPaymentBudgets());
  assert.equal(effective.cash.MOP, 500);
  assert.equal(effective.cash.HKD, undefined);
  assert.equal(nativeWallet([], 'MOP', 112, '카드').remaining, 112);
});

test('only budget/history currencies appear, while pending/canceled history never reduces balances', () => {
  const expenses = [expense('mop-cash', 'MOP', '현금', 100), expense('mop-card', 'MOP', '카드', 12),
    expense('hkd', 'HKD', '현금', 20), expense('pending', 'CNY', '현금', 50, '예정'), expense('cancel', 'KRW', '카드', 500, '취소')];
  const rows = visibleCurrencyBudgets(trip, expenses, sources, emptyPaymentBudgets());
  assert.deepEqual(rows.map(item => item.currency), ['CNY', 'MOP', 'HKD', 'KRW']);
  assert.equal(rows.find(item => item.currency === 'MOP').remaining, 500);
  assert.equal(rows.find(item => item.currency === 'HKD').remaining, 90);
  assert.equal(rows.find(item => item.currency === 'CNY').spent, 0);
  const cash = calculatePaymentBudgets(expenses, effectivePaymentBudgets(sources, emptyPaymentBudgets()));
  assert.equal(cash.cash.find(item => item.currency === 'MOP').remaining, 400);
  assert.equal(nativeWallet(expenses, 'MOP', 112, '카드').remaining, 100);
});

test('manual cash limits override allocations without adding the source budget again', () => {
  const config = { version: 1, cash: { MOP: 600, USD: 0 }, card: null };
  const effective = effectivePaymentBudgets(sources, config);
  assert.equal(effective.cash.MOP, 600);
  const rows = visibleCurrencyBudgets(trip, [], sources, config);
  assert.equal(rows.find(item => item.currency === 'MOP').budget, 612);
  assert.equal(rows.find(item => item.currency === 'USD').budget, 0);
  const cashOnly = visibleCurrencyBudgets(trip, [expense('cash', 'CNY', '현금', 20), expense('card', 'CNY', '카드', 80)], [], { version: 1, cash: { CNY: 100 }, card: null });
  assert.equal(cashOnly[0].spent, 20);
  assert.equal(cashOnly[0].remaining, 80);
});
