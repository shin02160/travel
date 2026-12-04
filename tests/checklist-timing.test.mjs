import test from 'node:test';
import assert from 'node:assert/strict';
import { checklistDue, checklistProcedureProgress, localChecklistDate, checklistPhase } from '../src/checklistTiming.js';
const row = (start, end = null, fields = {}) => ({ fields: { 상태: '예정', ...fields }, deadline: start ? { start, end } : null });
const now = Date.parse('2026-12-03T16:00:00Z');
test('local deadline dates do not shift at UTC midnight and ranges use their end', () => {
  assert.equal(checklistDue(row('2026-12-05'), now, 'Asia/Seoul').label, 'D-1');
  assert.equal(checklistDue(row('2026-12-05', '2026-12-07'), now, 'Asia/Seoul').label, 'D-3');
  assert.equal(checklistDue(row('2026-12-04'), now, 'Asia/Seoul').label, 'D-day');
  assert.equal(checklistDue(row('2026-12-03'), now, 'Asia/Seoul').label, '기한 초과');
  assert.equal(localChecklistDate(now, 'America/Los_Angeles'), '2026-12-03');
});
test('timed cutoffs honor actual timestamps, completed/missing dates have no warning', () => {
  assert.equal(checklistDue(row('2026-12-04T00:59:00+09:00'), now, 'Asia/Seoul').overdue, true);
  assert.equal(checklistDue(row('2026-12-04T01:01:00+09:00'), now, 'Asia/Seoul').label, 'D-day');
  assert.equal(checklistDue(row('2026-12-01', null, { 상태: '완료' }), now, 'Asia/Seoul'), null);
  assert.equal(checklistDue(row(null), now, 'Asia/Seoul'), null);
  assert.equal(checklistDue(row('2026-12-05'), now, null).issue, true);
  assert.equal(checklistDue(row('2026-12-05', '2026-12-04'), now, 'Asia/Seoul').issue, true);
});
test('DST ambiguous and nonexistent times are never guessed', () => {
  assert.equal(checklistDue(row('2026-11-01T01:30'), now, 'America/New_York').issue, true);
  assert.equal(checklistDue(row('2026-03-08T02:30'), now, 'America/New_York').issue, true);
});
test('procedure progress counts actual nested to-do blocks independently of products', () => {
  const blocks = [{ type: 'heading_2', text: '절차' }, { type: 'to_do', checked: true }, { type: 'toggle', children: [{ type: 'to_do', checked: false }] }];
  const progress = checklistProcedureProgress(blocks);
  assert.equal(progress.done, 1); assert.equal(progress.total, 2);
  assert.equal(checklistProcedureProgress().total, 0);
});
test('trip phase uses local start/end date boundaries and refuses unknown calendars', () => {
  const trip = { fields: { 여행기간: '2026-12-05 ~ 2026-12-08' } };
  assert.equal(checklistPhase(trip, now, 'Asia/Seoul'), '출발전');
  assert.equal(checklistPhase(trip, Date.parse('2026-12-04T15:00Z'), 'Asia/Seoul'), '여행중');
  assert.equal(checklistPhase(trip, Date.parse('2026-12-08T14:59Z'), 'Asia/Seoul'), '여행중');
  assert.equal(checklistPhase(trip, Date.parse('2026-12-08T15:00Z'), 'Asia/Seoul'), '귀국후');
  assert.equal(checklistPhase(trip, now, null), null);
});
