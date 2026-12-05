import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScheduleTimeline, scheduleClock } from '../src/scheduleTimelineModel.js';
import { buildRouteModel } from '../src/routeMapModel.js';
import { compareScheduleEvents, planDay, scheduleTiming } from '../src/todaySchedule.js';
import { dayBriefing } from '../src/travelPlanning.js';
import { renderOfflineTravel } from '../src/offlineTravel.js';
const day = '2026-12-05', zone = 'Asia/Macau';
const row = (id, time, routeOrder = null, type = '관광', extra = {}) => ({ id, title: id, routeOrder,
  date: { start: time.includes('T') || time === day ? time : `${day}T${time}+08:00` },
  fields: { 장소: `장소 ${id}`, 구분: type, 진행상태: '예정' }, coordinates: { lat: 22.15, lng: 113.55 }, ...extra });
const build = rows => buildScheduleTimeline(rows, { zone, now: 0 });
const entries = model => model.days.flatMap(day => day.entries);
const events = model => entries(model).flatMap(entry => entry.type === 'visit' ? entry.group.events : [entry.source]);
const ids = model => events(model).map(event => event.row.id);

test('new immigration and meal rows sort by start ahead of later numbered performances, on refresh too', () => {
  const existing = [row('공연', '18:00', 10, '공연'), row('하이터치', '21:45', 20, '공연')];
  const added = [row('입국심사', '11:23'), row('식사', '16:50', null, '식사')];
  const rows = [...existing, ...added], before = structuredClone(rows);
  assert.deepEqual(ids(build(rows)), ['입국심사', '식사', '공연', '하이터치']);
  assert.deepEqual(ids(build(structuredClone(rows).toReversed())), ids(build(rows)));
  assert.deepEqual(planDay(rows, day, zone, 0).events.map(event => event.row.id), ids(build(rows)));
  assert.deepEqual(rows, before);
});

test('route numbers are only tie breakers; unknown times follow confirmed starts without invented clocks', () => {
  const rows = [row('unknown-2', day, 2), row('late', '18:00', 1), row('same-2', '11:23', 20),
    row('same-1', '11:23', 10), row('same-none', '11:23'), row('unknown-1', day, 1), row('unknown-none', day)];
  const model = build(rows);
  assert.deepEqual(ids(model), ['same-1', 'same-2', 'same-none', 'late', 'unknown-1', 'unknown-2', 'unknown-none']);
  assert.ok(events(model).filter(event => event.row.id.startsWith('unknown')).every(event => event.stamp === null && !event.time));
});

test('transfers and excluded source records stay at their start time instead of following map endpoints', () => {
  const a = row('A', '18:00', 10), b = row('B', '20:00', 20);
  const transfer = row('A → B', '11:23', 30, '이동');
  const canceled = row('취소 기록', '16:00', 40); canceled.fields.진행상태 = '취소';
  const model = build([b, a, transfer, canceled]);
  assert.deepEqual(ids(model), ['A → B', '취소 기록', 'A', 'B']);
  assert.equal(entries(model)[0].resolved, true);
  assert.equal(model.days[0].unplaced.length, 0);
  assert.deepEqual(model.route.segments.map(s => [s.fromId, s.toId]), [['A', 'B']]);
});

test('international instants beat wall clocks and route orders; flight range clocks are preserved', () => {
  const departure = row('인천 출발', '2026-12-05T08:30:00+09:00', 30, '이동', { title: '인천 → 마카오', fields: { 장소: '인천공항 → 마카오공항', 구분: '이동', 진행상태: '확정' },
    date: { start: '2026-12-05T08:30:00+09:00', end: '2026-12-05T11:30:00+08:00' } });
  const macau = row('마카오 아침', '2026-12-05T08:00:00+08:00', 10);
  const arrivals = row('마카오 도착', '2026-12-05T11:30:00+08:00', 20);
  const rows = [arrivals, macau, departure], before = structuredClone(rows);
  assert.deepEqual(ids(build(rows)), ['인천 출발', '마카오 아침', '마카오 도착']);
  const timing = scheduleTiming(departure, zone);
  assert.equal(timing.time, '08:30'); assert.equal(timing.endTime, '11:30');
  assert.equal(compareScheduleEvents(timing, scheduleTiming(macau, zone)) < 0, true);
  assert.deepEqual(rows, before);
});

test('midnight ranges sort by the start, not the end, and a new next-day event stays next-day', () => {
  const night = row('야간 이동', '2026-12-05T23:30:00+08:00', 50, '이동', { date: {
    start: '2026-12-05T23:30:00+08:00', end: '2026-12-06T00:30:00+08:00' } });
  const next = row('익일 도착', '2026-12-06T00:40:00+08:00', 1);
  const model = build([next, night, row('저녁', '22:00', 100)]);
  assert.deepEqual(ids(model), ['저녁', '야간 이동', '익일 도착']);
  assert.equal(scheduleClock(events(model)[1]), '23:30–익일 00:30');
  assert.equal(model.days.at(-1).date, '2026-12-06');
});

test('opposite sides of local midnight remain globally chronological while retaining each local date label', () => {
  const rows = [row('macau-late', '2026-12-05T23:50:00+08:00'), row('seoul-midnight', '2026-12-06T00:10:00+09:00'),
    row('macau-early', '2026-12-05T23:00:00+08:00')];
  const model = build(rows);
  assert.deepEqual(ids(model), ['macau-early', 'seoul-midnight', 'macau-late']);
  assert.deepEqual(model.days.map(day => day.date), ['2026-12-05', '2026-12-06', '2026-12-05']);
  assert.equal(new Set(model.days.map(day => day.key)).size, 3);
  const timed = events(model).map(event => event.stamp);
  assert.deepEqual(timed, timed.toSorted((a, b) => a - b));
});

test('a map facility group cannot hide an intervening transfer or activity in the timeline', () => {
  const first = row('첫 활동', '14:00', 10), last = row('마지막 활동', '18:00', 20);
  first.fields.장소 = last.fields.장소 = '같은 공연장';
  first.title = '같은 공연장 · 첫 활동'; last.title = '같은 공연장 · 마지막 활동';
  const meal = row('식사', '16:50', 30, '식사');
  const model = build([last, meal, first]);
  assert.deepEqual(model.route.visitGroups[0].eventIds, ['첫 활동', '마지막 활동']);
  assert.deepEqual(ids(model), ['첫 활동', '식사', '마지막 활동']);
  assert.deepEqual(entries(model).map(entry => entry.group.number), [1, 2, 1]);
  assert.deepEqual(buildRouteModel([last, meal, first], { zone }), model.route);
  assert.deepEqual(model.route.visitGroups[0].eventIds, ['첫 활동', '마지막 활동']);
});

test('search does not change the next visit and offline exports use the same chronological timeline', () => {
  const rows = [row('공연', '18:00', 10), row('식사', '16:50')];
  assert.equal(buildScheduleTimeline(rows, { zone, now: 0 }, '공연').next.row.id, '식사');
  const html = renderOfflineTravel({ trip: { title: 'QA', calendarZone: zone, fields: {} }, sections: { schedule: rows } });
  assert.ok(html.indexOf('식사') < html.indexOf('공연'));
});

test('next-visit briefing agrees with the timeline even when map plan starts with a later performance', () => {
  const rows = [row('공연', '18:00', 10), row('하이터치', '21:45', 20), row('미정', day, 30), row('식사', '16:50')];
  const data = { trip: { calendarZone: zone, fields: { 여행기간: day } }, sections: { schedule: rows, bookings: [] } };
  const brief = dayBriefing(data, day, Date.parse('2026-12-05T08:00:00Z'));
  assert.equal(brief.next.row.id, '식사');
  assert.equal(brief.first.row.id, '식사');
});
