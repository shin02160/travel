import test from 'node:test';
import assert from 'node:assert/strict';
import { smartChecklistGroups } from '../src/checklistSmart.js';
const trip = { fields: { 여행기간: '2026-12-05 ~ 2026-12-08' } };
const row = (id, phase, date = null, group = '실행 항목') => ({ id, fields: { 상태: '예정', 단계: phase, 기한: date, '관리 구분': group } });
test('smart grouping prioritizes overdue, today, tomorrow without hiding other phases or candidates', () => {
  const rows = [row('tomorrow', '여행중', '2026-12-05'), row('today', '출발전', '2026-12-04'), row('overdue', '출발전', '2026-12-03'),
    row('before', '출발전'), row('during', '여행중'), row('candidate', '출발전', '2026-12-03', '맛집·카페 후보')];
  const groups = smartChecklistGroups(rows, trip, Date.parse('2026-12-04T00:00Z'), 'Asia/Seoul');
  assert.deepEqual(groups[0].rows.map(row => row.id), ['overdue', 'today', 'tomorrow']);
  assert.equal(groups[1].label, '출발 전 준비');
  assert.deepEqual(groups[1].rows.map(row => row.id), ['before']);
  assert.equal(groups.flatMap(group => group.rows).length, rows.length);
});
test('local trip start, return day and post-trip headings preserve records', () => {
  const rows = [row('a', '출발전'), row('b', '여행중'), row('c', '귀국후')];
  for (const [time, label] of [['2026-12-04T15:00Z', '여행 당일 확인'], ['2026-12-07T15:00Z', '귀국 전 확인'], ['2026-12-08T15:00Z', '귀국 후 정리']]) {
    const result = smartChecklistGroups(rows, trip, Date.parse(time), 'Asia/Seoul');
    assert.equal(result[0].label, label); assert.equal(result.flatMap(group => group.rows).length, 3);
  }
  assert.equal(smartChecklistGroups(rows, trip, Date.now(), null)[0].label, '전체 항목');
});
