import test from 'node:test';
import assert from 'node:assert/strict';
import { renderOfflineTravel } from '../src/offlineTravel.js';
import { spawnSync } from 'node:child_process';
import { scheduleTiming, planDay } from '../src/todaySchedule.js';
import { buildRouteModel, routeDates } from '../src/routeMapModel.js';
import { buildScheduleTimeline, scheduleClock } from '../src/scheduleTimelineModel.js';
import { formatDateTime, formatScheduleDateTime, formatRecordDateTime } from '../src/dateDisplay.js';

const event = (id, start, place = 'Broadway Theatre, Macau', end = null) => ({ id, title: id,
  fields: { 일시: [start, end].filter(Boolean).join(' ~ '), 장소: place, 구분: '공연', 진행상태: '예정' },
  date: { start, end, timeZone: null }, coordinates: { lat: 22.14677, lng: 113.55204 },
});
const zone = 'Asia/Macau';

test('Notion UTC acceptance times convert to each event location without changing the source', () => {
  const cases = [
    ['티켓 교환', '2026-12-05T06:00:00.000Z', '14:00'],
    ['사운드체크 입장', '2026-12-05T07:15:00.000Z', '15:15'],
    ['사운드체크 관람', '2026-12-05T07:45:00.000Z', '15:45'],
    ['본 공연 입장', '2026-12-05T09:00:00.000Z', '17:00'],
    ['공연 시작', '2026-12-05T10:00:00Z', '18:00'],
  ];
  for (const [title, start, clock] of cases) {
    const row = event(title, start), original = structuredClone(row);
    const timing = scheduleTiming(row, zone);
    assert.equal(timing.time, clock);
    assert.equal(timing.day, '2026-12-05');
    assert.equal(timing.stamp, Date.parse(start));
    assert.equal(formatScheduleDateTime(row, zone), `2026-12-05 ${clock}`);
    assert.deepEqual(row, original);
  }
});

test('mixed-country itineraries use Korean, Macau and mainland local clocks per event', () => {
  const departure = event('인천 출발', '2026-12-04T23:30:00Z', '인천국제공항(ICN)');
  const arrival = event('마카오 도착', '2026-12-05T03:30:00Z', '마카오 국제공항(MFM)');
  const guangzhou = event('광저우 아침', '2026-12-07T01:00:00Z', '广州市天河区');
  assert.equal(scheduleTiming(departure, zone).zone, 'Asia/Seoul');
  assert.equal(scheduleTiming(departure, zone).time, '08:30');
  assert.equal(scheduleTiming(arrival, 'Asia/Seoul').time, '11:30');
  assert.equal(scheduleTiming(guangzhou, zone).zone, 'Asia/Shanghai');
  assert.equal(scheduleTiming(guangzhou, zone).time, '09:00');
  const returning = event('귀국', '2026-12-08T05:20:00Z', '광저우 바이윈공항 → 인천국제공항', '2026-12-08T08:40:00Z');
  const timing = scheduleTiming(returning, zone);
  assert.equal(timing.time, '13:20');
  assert.equal(timing.endTime, '17:40');
  assert.match(scheduleClock(timing), /13:20 \(Asia\/Shanghai\).*17:40 \(Asia\/Seoul\)/);
  assert.equal(formatScheduleDateTime(returning, zone), '2026-12-08 13:20 (Asia/Shanghai) ~ 2026-12-08 17:40 (Asia/Seoul)');
});

test('local dates are shared by day selection, maps, timelines, next-event checks and midnight ranges', () => {
  const row = event('날짜 경계', '2026-12-04T23:30:00Z', '인천공항', '2026-12-05T00:30:00Z');
  assert.deepEqual(routeDates([row], null, null, zone).dates, ['2026-12-05']);
  assert.equal(buildRouteModel([row], { zone }).rows[0].date, '2026-12-05');
  assert.equal(buildScheduleTimeline([row], { zone }).days[0].date, '2026-12-05');
  assert.equal(planDay([row], '2026-12-04', zone, 0).events.length, 0);
  assert.equal(planDay([row], '2026-12-05', zone, Date.parse('2026-12-04T23:00Z')).next.time, '08:30');
  const midnight = event('다음 날 종료', '2026-12-05T15:30:00Z', 'Macau', '2026-12-05T16:30:00Z');
  assert.equal(scheduleClock(scheduleTiming(midnight, zone)), '23:30–익일 00:30');
  assert.equal(formatScheduleDateTime(midnight, zone), '2026-12-05 23:30 ~ 2026-12-06 00:30');
});

test('time comparisons and explicit route order work after localization; untimed rows stay untimed', () => {
  const rows = [event('late', '2026-12-05T07:45Z'), event('early', '2026-12-05T06:00Z'), event('middle', '2026-12-05T07:15Z')];
  const day = planDay(rows, '2026-12-05', zone, Date.parse('2026-12-05T06:30Z'));
  assert.deepEqual(day.events.map(e => e.time), ['14:00', '15:15', '15:45']);
  assert.equal(day.next.time, '15:15');
  const planned = rows.map((row, i) => ({ ...row, routeOrder: (i + 1) * 10 }));
  assert.deepEqual(planDay(planned, '2026-12-05', zone, 0).events.map(e => e.row.id), ['late', 'early', 'middle']);
  const untimed = event('하이터치 종료 미정', '2026-12-05');
  assert.equal(scheduleTiming(untimed, zone).time, undefined);
  assert.equal(scheduleTiming(untimed, zone).stamp, null);
  assert.equal(scheduleClock(scheduleTiming(untimed, zone)), '시간 미정');
  assert.equal(formatScheduleDateTime(untimed, zone), '2026-12-05');
});

test('booking summaries, expanded dates and schedule-backed transport use the same local formatting', () => {
  const row = { title: 'Macau 호텔', location: 'Macau', fields: {}, briefing: { useDate: {
    start: '2026-12-05T07:00:00Z', end: null, timeZone: null,
  } } };
  assert.equal(formatRecordDateTime('2026-12-05T07:00:00Z', row, zone, '이용일'), '2026-12-05 15:00');
  assert.equal(formatDateTime('2026-12-05', { timeZone: zone }), '2026-12-05');
  assert.equal(formatScheduleDateTime(event('이미 정상', '2026-12-05T18:00:00+08:00'), zone), '2026-12-05 18:00');
  const invalid = event('날짜 미정', null); invalid.fields.일시 = null;
  assert.equal(scheduleTiming(invalid, zone).day, null);
});

test('viewer timezone and a fresh process cannot change itinerary clocks or dates', () => {
  const script = `import { scheduleTiming } from './src/todaySchedule.js';
    console.log(JSON.stringify(scheduleTiming(${JSON.stringify(event('공연', '2026-12-05T06:00Z'))}, 'Asia/Macau')));`;
  const results = ['Asia/Seoul', 'Asia/Macau', 'America/Los_Angeles', 'UTC'].map(TZ => {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: process.cwd(), env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(result.status, 0);
    return result.stdout;
  });
  assert.ok(results.every(result => result === results[0]));
});


test('UTC zone aliases are storage zones and offline exports share localized display values', () => {
  const row = event('티켓 교환', '2026-12-05T06:00:00Z');
  for (const timeZone of ['UTC', 'Etc/UTC', 'Etc/GMT']) {
    assert.equal(scheduleTiming({ ...row, date: { ...row.date, timeZone } }, zone).time, '14:00');
  }
  const deadline = { fields: {}, deadline: { start: '2026-12-05T06:00:00Z', timeZone: 'Asia/Macau' } };
  assert.equal(formatRecordDateTime(deadline.deadline.start, deadline, zone, '기한'), '2026-12-05 14:00');
  const html = renderOfflineTravel({ trip: { title: 'QA', calendarZone: zone, fields: {} },
    sections: { schedule: [row], bookings: [] } });
  assert.ok(html.includes('2026-12-05 14:00'));
  assert.ok(!html.includes('2026-12-05 06:00'));
});
