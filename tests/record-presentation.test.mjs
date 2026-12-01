import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPresentation } from '../src/recordPresentation.js';

test('record summaries preserve all other fields in detail and keep statuses in the header', () => {
  for (const [tab, fields, statusFields] of [
    ['bookings', { 예약유형: '숙소', 이용일: '2026-12-05', 예약상태: '확정', 결제상태: '미결제', 메모: '유지할 메모' }, ['예약상태', '결제상태']],
    ['checklist', { 분류: '서류', 기한: '2026-12-04', 단계: '출발전', 상태: '예정', 메모: '메모' }, ['상태']],
    ['shopping', { 분류: '선물', 매장: '현지 매장', 구매예정일: '2026-12-05', 위치: '주소', 추천품목: '목록', 상태: '예정' }, ['상태']],
    ['expenses', { 통화: 'CNY', '현지 금액': 0, '원화 확정액': -1000, 결제자: '가족', 결제수단: '카드', 정산여부: false }, ['정산여부']],
  ]) {
    const before = structuredClone(fields);
    const result = recordPresentation(tab, fields, statusFields);
    assert.equal(result.expandable, true);
    assert.ok(Object.keys(result.summary).length <= ({ bookings: 2, checklist: 3, shopping: 4, expenses: 6 }[tab]));
    const restored = { ...result.summary, ...result.details, ...Object.fromEntries(statusFields.map(name => [name, fields[name]])) };
    assert.deepEqual(restored, fields);
    assert.deepEqual(fields, before);
    for (const field of statusFields) assert.equal(Object.hasOwn(result.details, field), false);
  }
});

test('expense currency remains above amounts, including zero and refunds, and other lists stay readable', () => {
  const r = recordPresentation('expenses', { '원화 확정액': -100, '현지 금액': 0, 통화: 'CNY' });
  assert.deepEqual(Object.keys(r.summary), ['통화', '현지 금액', '원화 확정액']);
  assert.equal(r.summary['현지 금액'], 0);
  assert.deepEqual(recordPresentation('budgets', { '예산 KRW': 50000 }).summary, { '예산 KRW': 50000 });
  assert.deepEqual(recordPresentation('shopping', { 매장: null, 위치: '주소' }).details, { 매장: null, 위치: '주소' });
});
