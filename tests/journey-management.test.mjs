import test from 'node:test';
import assert from 'node:assert/strict';
import { essentialsRows, recordSearch, completedFootprints } from '../src/essentialsPresentation.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';
const row = (id, status, extra = {}) => ({ id, title: `항목 ${id}`, fields: { 상태: status, ...extra } });

test('essentials status and incomplete ordering keep original data and stable source order', () => {
  const rows = [row('a', '완료'), row('b', '예정'), row('c', '취소'), row('d', '진행중'), row('e', null)];
  const original = structuredClone(rows);
  assert.deepEqual(essentialsRows(rows, { status: '미완료' }).map(r => r.id), ['b', 'd', 'e']);
  assert.deepEqual(essentialsRows(rows, { status: '완료' }).map(r => r.id), ['a']);
  assert.deepEqual(essentialsRows(rows, { order: 'incomplete' }).map(r => r.id), ['b', 'd', 'e', 'a', 'c']);
  assert.deepEqual(essentialsRows(rows), original);
  assert.deepEqual(rows, original);
});
test('shopping searches authored store, location, recommendation and memo without combining branch identities', () => {
  const a = row('a', '예정', { 매장: '廣州 지점', 메모: '현장 재고 미확인' });
  const b = row('b', '예정', { 매장: '上海 지점' });
  assert.equal(recordSearch(a, '廣州', 'shopping'), true);
  assert.equal(recordSearch(b, '廣州', 'shopping'), false);
  assert.equal(recordSearch(a, '재고', 'shopping'), true);
  assert.equal(recordSearch(a, '廣州', 'bookings'), false);
});
test('completed footprints never label a planned or canceled activity as a recorded visit', () => {
  const groups = [{ id: 'same-place', events: [row('a', '완료'), row('b', '예정')].map(r => ({ row: { ...r, fields: { 진행상태: r.fields.상태 } } })) },
    { id: 'planned', events: [{ row: { fields: { 진행상태: '예정' } } }] }];
  const result = completedFootprints(groups);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].activities.map(r => r.id), ['a']);
  assert.equal(groups[0].events.length, 2);
});
test('new view preferences restore by trip and reject malformed saved selections', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const saved = readTripViewState('one', storage);
  saved.filters.checklist = { query: '', category: null, status: '미완료', order: 'incomplete' };
  saved.shoppingView = 'collection'; saved.todayView = 'map';
  saveTripViewState('one', saved, storage);
  assert.deepEqual(readTripViewState('one', storage), saved);
  assert.equal(readTripViewState('two', storage).todayView, 'timeline');
  assert.equal(readTripViewState('two', storage).filters.checklist.status, null);
  const invalid = readTripViewState('one', { getItem: () => JSON.stringify({ todayView: 'invalid', shoppingView: 'unknown', filters: { checklist: { status: [], order: 'write' } } }) });
  assert.equal(invalid.shoppingView, 'list'); assert.equal(invalid.filters.checklist.order, 'original'); assert.equal(invalid.filters.checklist.status, null);
});
