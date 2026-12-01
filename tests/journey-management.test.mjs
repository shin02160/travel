import test from 'node:test';
import assert from 'node:assert/strict';
import { essentialsRows, recordSearch, completedFootprints } from '../src/essentialsPresentation.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';
const row = (id, status, extra = {}) => ({ id, title: `항목 ${id}`, fields: { 상태: status, ...extra } });

test('essentials always sort by status while keeping source data and filters intact', () => {
  const rows = [row('a', '완료'), row('b', '예정'), row('c', '취소'), row('d', '진행중'), row('e', null)];
  const original = structuredClone(rows);
  assert.deepEqual(essentialsRows(rows, { status: '미완료' }).map(r => r.id), ['d', 'b', 'e']);
  assert.deepEqual(essentialsRows(rows, { status: '완료' }).map(r => r.id), ['a']);
  assert.deepEqual(essentialsRows(rows, { order: 'incomplete' }).map(r => r.id), ['d', 'b', 'a', 'c', 'e']);
  assert.deepEqual(essentialsRows(rows).map(r => r.id), ['d', 'b', 'a', 'c', 'e']);
  assert.deepEqual(rows, original);
});

test('active essentials sort deadlines within each status, with overdue first and no deadline last', () => {
  const rows = [row('done', '완료', { 기한: '2026-01-01' }), row('planned-soon', '예정', { 기한: '2026-12-02' }),
    row('active-none', '진행중'), row('active-later', '진행중', { 기한: '2026-12-06' }),
    row('planned-none', '예정'), row('active-overdue', '진행중', { 기한: '2026-11-30' }),
    row('planned-overdue', '예정', { 기한: '2026-11-29' })];
  const copy = structuredClone(rows);
  assert.deepEqual(essentialsRows(rows, { zone: 'Asia/Seoul' }).map(r => r.id),
    ['active-overdue', 'active-later', 'active-none', 'planned-overdue', 'planned-soon', 'planned-none', 'done']);
  assert.deepEqual(rows, copy);
});

test('deadline sorting respects timezone, time-of-day, all-day cutoff and stable ties', () => {
  const rows = [row('all-day', '예정', { 기한: '2026-12-05' }),
    { ...row('later', '예정'), deadline: { start: '2026-12-05T09:00', timeZone: 'Asia/Seoul' } },
    { ...row('offset', '예정'), deadline: { start: '2026-12-04T23:30Z' } },
    row('tie-a', '진행중', { 기한: '2026-12-04' }), row('tie-b', '진행중', { 기한: '2026-12-04' })];
  assert.deepEqual(essentialsRows(rows, { zone: 'Asia/Seoul' }).map(r => r.id), ['tie-a', 'tie-b', 'offset', 'later', 'all-day']);
  assert.deepEqual(essentialsRows(rows, { status: '예정', zone: 'Asia/Seoul' }).map(r => r.id), ['offset', 'later', 'all-day']);
});

test('invalid deadlines stay behind valid ones; completed and other statuses preserve source order', () => {
  const rows = [row('bad', '예정', { 기한: '2026-02-30' }), row('tail', '예정', { 기한: '2026-12-05junk' }),
    row('valid', '예정', { 기한: '2026-12-05' }), row('done-later', '완료', { 기한: '2026-12-08' }),
    row('done-earlier', '완료', { 기한: '2026-12-01' }), row('canceled', '취소')];
  assert.deepEqual(essentialsRows(rows).map(r => r.id), ['valid', 'bad', 'tail', 'done-later', 'done-earlier', 'canceled']);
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
