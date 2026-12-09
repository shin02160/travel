import test from 'node:test';
import assert from 'node:assert/strict';
import { checklistRows, checklistSummary, management, normalizeChecklistFilters } from '../src/checklistModel.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';

const row = (id, fields = {}, extra = {}) => ({ id, title: `候補 ${id}`, fields: { 상태: '예정', 분류: '기타', '관리 구분': '실행 항목', ...fields }, ...extra });
test('CHK-03/06/09: management, category and trimmed title/memo search compose without mutating rows', () => {
  const rows = [row('friend', { '관리 구분': '맛집·카페 후보', 메모: 'Milk Tea 17' }), row('reels', { '관리 구분': '맛집·카페 후보', 상태: '완료' }), row('delivery', { '관리 구분': '맛집·카페 후보' }), row('work'), row('future', { '관리 구분': '신규 값' }), row('null', { '관리 구분': null })];
  const before = structuredClone(rows);
  assert.equal(checklistRows(rows).length, 6);
  assert.deepEqual(checklistRows(rows, { managementCategory: '맛집·카페 후보' }).map(r => r.id), ['delivery', 'friend', 'reels']);
  assert.deepEqual(checklistRows(rows, { managementCategory: '맛집·카페 후보', category: '기타', query: '  MILK Tea ' }).map(r => r.id), ['friend']);
  assert.deepEqual(checklistRows(rows, { managementCategory: '미분류' }).map(r => r.id), ['future', 'null']);
  assert.equal(management(rows[4]), '미분류');
  assert.equal(normalizeChecklistFilters({ category: '삭제된 값' }, rows).category, '');
  assert.deepEqual(rows, before);
});
test('CHK-11/12/13: preparation uses only status-completed trustworthy top-level work, independent of packing checkbox', () => {
  const rows = [row('a', { 상태: '완료' }), row('b'), row('parcel', { '관리 구분': '택배·수령' }),
    ...Array.from({ length: 4 }, (_, i) => row(`child${i}`, { 상태: '완료' }, { parentIds: ['parcel'] })),
    row('friend', { '관리 구분': '맛집·카페 후보' }), row('reels', { '관리 구분': '맛집·카페 후보' }), row('unknown', { '관리 구분': null })];
  assert.deepEqual(checklistSummary(rows), { total: 3, done: 1, percent: 33, required: 0 });
  assert.equal(checklistRows(rows, { managementCategory: '맛집·카페 후보' }).length, 2);
  assert.equal(checklistSummary(rows).percent, 33);
  assert.equal(checklistSummary([row('candidate', { '관리 구분': '관광 후보' })]).percent, null);
  assert.equal(checklistSummary([row('uncertain', {}, { parentRelationUncertain: true })]).total, 0);
  assert.equal(checklistSummary([row('packing', { 분류: '준비물', 상태: '예정', '준비 완료': true })]).done, 0);
  assert.equal(checklistSummary([row('packing', { 분류: '준비물', 상태: '완료', '준비 완료': false })]).done, 1);
});
test('CHK-07/08/18: legacy category remains separate, basic exclusion migrates, invalid management resets and trips stay isolated', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  storage.setItem('travel:view:v1:a', JSON.stringify({ filters: { checklist: { query: 'friend', category: '기타' }, expenses: { query: 'expense' } } }));
  const legacy = readTripViewState('a', storage);
  assert.equal(legacy.checklistFilter.category, '기타');
  assert.equal(legacy.checklistFilter.query, 'friend');
  assert.equal(legacy.checklistFilter.managementCategory, '전체');
  assert.equal(legacy.filters.expenses.query, 'expense');
  saveTripViewState('a', { ...legacy, checklistFilter: { group: '기본', state: '미완료', category: '기타', query: '' } }, storage);
  assert.equal(readTripViewState('a', storage).checklistFilter.state, '전체');
  saveTripViewState('a', { ...legacy, checklistFilter: { managementCategory: 'injected', category: '기타' } }, storage);
  assert.equal(readTripViewState('a', storage).checklistFilter.managementCategory, '전체');
  assert.equal(readTripViewState('a', storage).checklistFilter.category, '기타');
  assert.equal(readTripViewState('b', storage).checklistFilter.category, '');
});
