import test from 'node:test';
import assert from 'node:assert/strict';
import { checklistDone, checklistState, checklistRows, checklistHierarchy, checklistSummary, priorityLabel } from '../src/checklistModel.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';
const row = (id, fields = {}, extra = {}) => ({ id, title: `항목 ${id}`, fields: { 상태: '예정', '관리 구분': '실행 항목', ...fields }, ...extra });

test('completion source remains independent for packing and ordinary tasks', () => {
  assert.equal(checklistDone(row('1', { 상태: '완료', '준비 완료': false, 분류: '서류' })), true);
  assert.equal(checklistDone(row('2', { 상태: '완료', '준비 완료': false, 분류: '준비물' })), false);
  assert.equal(checklistDone(row('3', { 상태: '예정', '준비 완료': true, 분류: '준비물' })), true);
});
test('default list includes candidates, completed and unclassified; management filter is independent', () => {
  const rows = [row('a'), row('b', { '관리 구분': null }), row('c', { '관리 구분': '맛집·카페 후보' }), row('d', { 상태: '완료' })];
  assert.deepEqual(checklistRows(rows).map(row => row.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(checklistRows(rows, { group: '맛집·카페 후보' }).map(row => row.id), ['c']);
  assert.equal(checklistRows(rows, { group: '전체', state: '전체' }).length, 4);
});
test('sort priority then range-end deadline then stable ID, no deadline last; completed last', () => {
  const rows = [row('z', { 우선순위: '높음' }), row('b', { 우선순위: '높음', 기한: '2026-12-04 ~ 2026-12-08' }),
    row('a', { 우선순위: '높음', 기한: '2026-12-06' }), row('c', { 우선순위: '보통', 기한: '2026-12-01' }), row('d', { 상태: '완료', 우선순위: '높음' })];
  assert.deepEqual(checklistRows(rows, { state: '전체' }).map(row => row.id), ['a', 'b', 'z', 'c', 'd']);
  assert.equal(checklistRows(rows, { sort: 'deadline' })[0].id, 'c');
  assert.deepEqual(checklistRows([rows[1], rows[0], rows[2]], { state: '전체' }).map(row => row.id), ['a', 'b', 'z']);
});
test('priority is an independent combination filter and null is explicitly unassigned', () => {
  const rows = [row('a', { 우선순위: '높음', 단계: '여행중', 분류: '서류' }), row('b', { 우선순위: null }), row('c', { 우선순위: '높음', 상태: '완료' })];
  assert.equal(priorityLabel(rows[1]), '미지정');
  assert.equal(priorityLabel(row('unknown', { 우선순위: '__proto__' })), '미지정');
  assert.equal(checklistState(row('legacy', { 상태: '취소' })), '취소');
  assert.deepEqual(checklistRows(rows, { state: '완료', priority: '필수' }).map(row => row.id), ['c']);
  assert.equal(checklistRows(rows, { priority: '필수', phase: '여행중', category: '서류', query: '항목' }).length, 1);
  assert.equal(checklistRows(rows, { priority: '필수', phase: '귀국후' }).length, 0);
});

test('timed deadline sorting compares instants across offsets and puts unresolved times last', () => {
  const rows = [row('a', { 기한: '2026-12-05T08:00:00Z' }), row('b', { 기한: '2026-12-05T09:00:00+09:00' }),
    row('c', { 기한: '2026-12-05T01:00' })];
  assert.deepEqual(checklistRows(rows, { sort: 'deadline' }).map(row => row.id), ['b', 'a', 'c']);
});
test('hierarchy rejects cycles, missing and multiple parents without losing legacy records', () => {
  const rows = [row('a', {}, { parentIds: ['b'] }), row('b', {}, { parentIds: ['a'] }), row('c', {}, { parentIds: ['missing'] }),
    row('d', {}, { parentIds: ['a', 'b'] }), row('e', {}, { parentIds: ['d'] }), row('f', {}, { relationIncomplete: true })];
  const tree = checklistHierarchy(rows);
  assert.deepEqual(tree.roots.map(row => row.id), ['a', 'b', 'c', 'd', 'f']);
  assert.equal(tree.children('d')[0].id, 'e');
  assert.equal(tree.warnings.size, 5);
});
test('preparation denominator excludes children, candidates and unclassified, with no invented percentage', () => {
  const rows = Array.from({ length: 10 }, (_, i) => row(String(i), { 상태: i < 5 ? '완료' : '예정', 우선순위: i >= 8 ? '높음' : null }));
  rows.push(...Array.from({ length: 4 }, (_, i) => row(`child${i}`, {}, { parentIds: ['9'] })));
  rows.push(...Array.from({ length: 3 }, (_, i) => row(`candidate${i}`, { '관리 구분': '맛집·카페 후보' })));
  assert.deepEqual(checklistSummary(rows), { total: 10, done: 5, percent: 50, required: 2 });
  assert.deepEqual(checklistSummary([row('legacy', { '관리 구분': null })]), { total: 0, done: 0, percent: null, required: 0 });
});
test('trip-scoped filter and selection persist, invalid saved values are rejected', () => {
  const storage = new Map(); const adapter = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  const state = readTripViewState('a', adapter);
  state.checklistFilter = { ...state.checklistFilter, priority: '필수', group: '전체', sort: 'deadline' };
  state.checklistSelected = '00000000-0000-4000-8000-000000000001';
  saveTripViewState('a', state, adapter);
  assert.equal(readTripViewState('a', adapter).checklistFilter.priority, '필수');
  assert.equal(readTripViewState('a', adapter).checklistSelected, state.checklistSelected);
  assert.equal(readTripViewState('b', adapter).checklistSelected, null);
  state.checklistFilter.state = 'injected'; saveTripViewState('a', state, adapter);
  assert.equal(readTripViewState('a', adapter).checklistFilter.state, '전체');
});
