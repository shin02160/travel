import test from 'node:test';
import assert from 'node:assert/strict';
import { deadlineState, preparationItems, dayBriefing } from '../src/travelPlanning.js';
import { bookingBriefing } from '../server/travelPlanning.js';

const now = Date.parse('2026-12-05T09:00:00+09:00'), zone = 'Asia/Seoul';
const data = () => ({ trip: { calendarZone: zone, fields: { 여행기간: '2026-12-05 ~ 2026-12-08' } },
  sections: { schedule: [], checklist: [], bookings: [] } });
const visit = (id, time, title = id) => ({ id, title, date: { start: `2026-12-05T${time}+09:00` }, fields: { 진행상태: '예정', 장소: title } });

test('date-only deadlines include the whole local day, timed deadlines use the real cutoff', () => {
  assert.equal(deadlineState('2026-12-05', now, zone).label, '오늘 마감');
  assert.equal(deadlineState('2026-12-05T08:59+09:00', now, zone).state, 'overdue');
  assert.equal(deadlineState('2026-12-06', Date.parse('2026-12-05T16:00Z'), zone).label, '오늘 마감');
  assert.equal(deadlineState('2026-12-04T17:00-08:00', now, zone).label, '오늘 마감');
  for (const value of ['2026-02-30', '2026-12-05junk', '2026-12-05T25:00']) assert.equal(deadlineState(value, now, zone).state, 'unknown');
  assert.equal(deadlineState('2026-12-05', now, null).state, 'unknown');
});

test('preparation uses real deadlines, keeps unregistered deadlines and excludes ended items', () => {
  const d = data();
  d.sections.checklist = ['예정', '완료', '취소'].map((status, i) => ({ id: `c${i}`, title: status, fields: { 상태: status, 기한: '2026-12-04' } }));
  d.sections.bookings = [{ id: 'unknown', title: '확인', fields: {} },
    { id: 'booked', title: '숙소', fields: { 예약상태: '확정' }, briefing: { cancellationDeadline: { start: '2026-12-06' } } },
    { id: 'past', title: '지난 예약', fields: { 이용일: '2026-12-04' } }];
  const items = preparationItems(d, now);
  assert.deepEqual(items.map(x => x.id), ['checklist:c0', 'cancellation:booked', 'reservation:unknown']);
  assert.equal(items.at(-1).label, '기한 미등록');
  assert.equal(d.sections.bookings[1].fields.예약상태, '확정');
});

test('briefing preserves route order, separates transfer and shows current-day lodging', () => {
  const d = data();
  d.sections.schedule = [visit('a', '08:00'), visit('transfer', '09:30', 'a → b'), visit('b', '10:00')];
  d.sections.bookings = [{ id: 'hotel', title: '호텔', fields: { 예약유형: '숙소', 이용일: '2026-12-04 ~ 2026-12-06' }, briefing: { address: '현지 주소' } },
    { id: 'canceled', fields: { 예약상태: '취소', 이용일: '2026-12-05' } }];
  const b = dayBriefing(d, '2026-12-05', now);
  assert.equal(b.first.row.id, 'a');
  assert.equal(b.next.id, 'b');
  assert.equal(b.transfer.id, 'transfer');
  assert.deepEqual(b.bookings.map(x => x.id), ['hotel']);
  assert.equal(b.lodgings[0].briefing.address, '현지 주소');
  d.sections.schedule[1].date = { start: '2026-12-05T08:30+09:00', end: '2026-12-05T09:30+09:00' };
  assert.equal(dayBriefing(d, '2026-12-05', now).transfer.id, 'transfer');
});

test('optional booking date fields are type checked and preserve date timezone', () => {
  const b = bookingBriefing({ 예약기한: { type: 'date', date: { start: '2026-12-04', time_zone: zone } }, 취소기한: { type: 'rich_text', rich_text: [] } });
  assert.equal(b.reservationDeadline.timeZone, zone);
  assert.equal(b.cancellationDeadline, null);
  assert.equal(b.useDate, null);
});

test('the unified next visit skips completed and ongoing activities inside a facility group', () => {
  const d = data();
  const past = visit('past', '08:00', '시설 A');
  const complete = visit('done', '10:00', '시설 A'); complete.fields.진행상태 = '완료';
  const ongoing = visit('ongoing', '10:30', '시설 B'); ongoing.fields.진행상태 = '진행중';
  d.sections.schedule = [past, complete, ongoing, visit('next', '11:00', '시설 C')];
  assert.equal(dayBriefing(d, '2026-12-05', now).next.row.id, 'next');
});
