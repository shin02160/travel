import test from 'node:test';
import assert from 'node:assert/strict';
import { shoppingGroups, shoppingRows, shoppingSummary, shoppingDate } from '../src/shoppingModel.js';
import { checklistSummary } from '../src/checklistModel.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';

const row = (id, fields = {}, extra = {}) => ({ id, title: `쇼핑 ${id}`, fields: { 상태: '예정', 우선순위: '보통', 분류: '뷰티', 유형: '구매품목', ...fields }, ...extra });
const now = Date.parse('2026-12-03T16:30:00Z');
test('shopping fixture has 23 planned records in 6/6/5/5/1 categories and no invented completion', () => {
  const counts = { '식품·차': 6, 뷰티: 6, '캐릭터·굿즈': 5, '커피·차·음료': 5, '생활·잡화': 1 };
  const rows = Object.entries(counts).flatMap(([category, count]) => Array.from({ length: count }, (_, i) => row(`${category}-${i}`, { 분류: category })));
  assert.equal(rows.length, 23);
  assert.deepEqual(Object.fromEntries(shoppingGroups(rows).map(group => [group.category, group.rows.length])), counts);
  assert.equal(shoppingSummary(rows).done, 0); assert.equal(shoppingSummary(rows).total, 23); assert.equal(shoppingSummary(rows).percent, 0);
});
test('unclassified and unknown categories preserve every record and raw category', () => {
  const rows = [row('a', { 분류: null }), row('b', { 분류: '옛 분류' }), row('c')];
  const groups = shoppingGroups(rows);
  assert.equal(groups.flatMap(group => group.rows).length, 3);
  assert.equal(groups.find(group => group.category === '미분류').rows.length, 2);
  assert.equal(rows[1].fields.분류, '옛 분류');
});

test('a category changed in Notion moves groups on the next read without duplicates or other field changes', () => {
  const item = row('category', { 메모: '원본', 기한: '2026-12-07', 구매예정일: '2026-12-06' });
  const rows = [item, row('other', { 분류: '식품·차' })];
  const before = { ...item.fields }; item.fields.분류 = '식품·차';
  const groups = shoppingGroups(rows);
  assert.equal(groups.length, 1); assert.equal(groups[0].category, '식품·차'); assert.equal(groups[0].rows.length, 2);
  assert.deepEqual(item.fields, { ...before, 분류: '식품·차' });
});
test('cancelled is excluded from incomplete and denominator, with empty denominator dash', () => {
  const rows = [row('a', { 상태: '완료' }), row('b', { 상태: '취소' }), row('c', { 상태: '진행중' }), row('d')];
  assert.deepEqual(shoppingRows(rows).map(row => row.id), ['c', 'd']);
  assert.deepEqual(shoppingRows(rows, { status: '취소' }).map(row => row.id), ['b']);
  assert.equal(shoppingSummary(rows).percent, 33);
  assert.equal(shoppingSummary([rows[1]]).percent, null);
  assert.equal(shoppingSummary([]).percent, null);
});
test('actual due date and planned date remain separate; only actual due triggers warnings', () => {
  const planned = row('planned', { 구매예정일: '2026-12-03' });
  assert.equal(shoppingDate(planned, now, 'Asia/Macau').due, null);
  assert.equal(shoppingDate(planned, now, null).text, '구매 예정 2026-12-03');
  assert.equal(shoppingDate(row('due', { 기한: '2026-12-05', 구매예정일: '2026-12-02' }), now, 'Asia/Macau').due.label, 'D-1');
  assert.equal(shoppingDate(row('none'), now, 'Asia/Macau').text, '기한 미지정');
  for (const 상태 of ['완료', '취소']) assert.equal(shoppingDate(row('old', { 상태, 기한: '2026-12-01' }), now, 'Asia/Macau').due, null);
});
test('range end and time cutoffs use destination calendar, unresolved zone is explicit', () => {
  const item = row('a', {}, { deadline: { start: '2026-12-01', end: '2026-12-07', timeZone: null } });
  assert.equal(shoppingDate(item, now, 'Asia/Macau').due.label, 'D-3');
  assert.equal(shoppingDate(item, now, null).due.issue, true);
  assert.equal(shoppingDate(row('b', { 기한: '2026-12-04T00:00:00+08:00' }), now, 'Asia/Macau').due.overdue, true);
});
test('filter intersections, deadline sort and priority sort are stable, purchase date is never a deadline', () => {
  const rows = [row('a', { 기한: '2026-12-07', 우선순위: '높음' }), row('b', { 기한: '2026-12-05' }),
    row('c', { 구매예정일: '2026-12-01' }), row('d', { 유형: '방문매장', 상태: '취소' })];
  assert.deepEqual(shoppingRows(rows, {}, 'Asia/Macau').map(row => row.id), ['b', 'a', 'c']);
  assert.deepEqual(shoppingRows(rows, { sort: 'priority' }, 'Asia/Macau').map(row => row.id), ['a', 'b', 'c']);
  assert.equal(shoppingRows(rows, { priority: '필수', type: '구매품목', category: '뷰티', query: '쇼핑' }).length, 1);
  assert.equal(shoppingRows(rows, { priority: '필수', type: '방문매장' }).length, 0);
});
test('shopping store completion cannot propagate to purchases, expenses or ordinary preparation', () => {
  const regular = [{ id: 'task', fields: { 상태: '예정', '관리 구분': '실행 항목' } }];
  const items = [row('store', { 유형: '방문매장' }), row('product')];
  const initial = checklistSummary(regular);
  items[0].fields.상태 = '완료';
  assert.equal(items[1].fields.상태, '예정');
  assert.deepEqual(checklistSummary(regular), initial);
  assert.deepEqual(shoppingSummary(items).types, { 구매품목: 1, 방문매장: 1, '준비·배송': 0, 미지정: 0 });
});
test('shopping filters, group collapse and selected record are trip scoped and migrate old filters', () => {
  const map = new Map(); const storage = { getItem: id => map.get(id), setItem: (id, data) => map.set(id, data) };
  const state = readTripViewState('a', storage);
  state.shoppingSelected = '00000000-0000-4000-8000-000000000001';
  state.shoppingCollapsed = ['뷰티']; state.shoppingFilter.priority = '필수';
  saveTripViewState('a', state, storage);
  assert.equal(readTripViewState('a', storage).shoppingSelected, state.shoppingSelected);
  assert.deepEqual(readTripViewState('a', storage).shoppingCollapsed, ['뷰티']);
  assert.equal(readTripViewState('b', storage).shoppingFilter.priority, '');
  storage.setItem('travel:view:v1:legacy', JSON.stringify({ filters: { shopping: { query: '메모', category: '뷰티', status: null } } }));
  const old = readTripViewState('legacy', storage);
  assert.equal(old.shoppingFilter.query, '메모'); assert.equal(old.shoppingFilter.status, '전체'); assert.equal(old.shoppingFilter.category, '뷰티');
});
