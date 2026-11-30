import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleTimeZone } from '../src/scheduleTimeZone.js';
import { scheduleTiming, tripCalendar } from '../src/todaySchedule.js';
import { linkedCity, tripCityCalendar } from '../server/schedule-cities.js';

const row = (start = '2026-12-05T09:30') => ({ id: 'a', fields: { 일시: start }, date: { start } });
const relation = (...ids) => ({ type: 'relation', has_more: false, relation: ids.map(id => ({ id })) });
const city = (id, zone) => ({ id, notionId: `notion-${id}`, zone });
const seoul = city('KR_SEOUL', 'Asia/Seoul'), macau = city('MO_MACAU', 'Asia/Macau');

test('named schedule timezone wins over visit city, then city wins over the trip default', () => {
  const event = { ...row(), city: seoul };
  assert.equal(scheduleTimeZone(event, 'Asia/Macau').source, '일정 방문 도시');
  assert.equal(scheduleTiming(event, 'Asia/Macau').stamp, Date.parse('2026-12-05T00:30Z'));
  event.date.timeZone = 'Europe/London';
  assert.equal(scheduleTimeZone(event, 'Asia/Macau').source, '일정 설정');
  assert.equal(scheduleTiming(event, 'Asia/Macau').stamp, Date.parse('2026-12-05T09:30Z'));
  delete event.date.timeZone; delete event.city;
  assert.equal(scheduleTiming(event, 'Asia/Macau').stamp, Date.parse('2026-12-05T01:30Z'));
});

test('offset dates retain the explicit source clock and never get mislabeled as the destination', () => {
  const event = { ...row('2026-12-05T09:30+09:00'), city: macau };
  const resolved = scheduleTimeZone(event, 'Asia/Macau');
  assert.equal(resolved.label, 'UTC+09:00');
  assert.match(resolved.notice, /다릅니다/);
  assert.equal(scheduleTiming(event, 'Asia/Macau').time, '09:30');
  assert.equal(scheduleTiming(event, 'Asia/Macau').stamp, Date.parse('2026-12-05T00:30Z'));
  event.city = seoul;
  assert.equal(scheduleTimeZone(event, null).label, 'Asia/Seoul');
  assert.equal(scheduleTimeZone(row('2026-12-05T00:00Z'), null).label, 'UTC');
});

test('missing and invalid zones remain explicit, date-only values do not invent times', () => {
  assert.equal(scheduleTiming(row(), null).stamp, null);
  const invalid = { ...row(), city: seoul, date: { start: '2026-12-05T09:30', timeZone: 'Asia/Invalid' } };
  assert.equal(scheduleTiming(invalid, 'Asia/Macau').stamp, null);
  const dateOnly = { ...row('2026-12-05'), city: seoul };
  assert.equal(scheduleTiming(dateOnly, null).zone, 'Asia/Seoul');
  assert.equal(scheduleTiming(dateOnly, null).stamp, null);
  assert.equal(scheduleTiming(dateOnly, null).time, undefined);
  assert.match(scheduleTimeZone({ ...row(), cityIssue: '도시 확인' }, 'Asia/Seoul').notice, /도시 확인/);
});

test('named city zones follow DST, including ambiguous/nonexistent clocks', () => {
  const event = { ...row('2026-07-01T09:00'), city: city('US_NYC', 'America/New_York') };
  assert.equal(scheduleTiming(event, 'Asia/Seoul').stamp, Date.parse('2026-07-01T13:00Z'));
  event.date.start = '2026-12-01T09:00';
  assert.equal(scheduleTiming(event, 'Asia/Seoul').stamp, Date.parse('2026-12-01T14:00Z'));
  for (const start of ['2026-11-01T01:30', '2026-03-08T02:30']) {
    event.date.start = start;
    assert.equal(scheduleTiming(event, 'Asia/Seoul').stamp, null);
  }
});

test('city relations stay inside the trip and an explicit default supports mixed-zone trips', () => {
  const cities = [seoul, macau];
  assert.equal(linkedCity(relation(seoul.notionId), cities).city.zone, 'Asia/Seoul');
  assert.equal(linkedCity(relation('foreign-city'), cities).city, null);
  assert.equal(linkedCity({ ...relation(seoul.notionId), has_more: true }, cities).city, null);
  assert.equal(linkedCity(relation(seoul.notionId, macau.notionId), cities).city, null);
  assert.equal(linkedCity(undefined, cities).issue, null);
  assert.equal(tripCityCalendar({ properties: {} }, cities, '2026-12-05').calendarZone, null);
  const selected = tripCityCalendar({ properties: { '기본 도시': relation(macau.notionId) } }, cities, '2026-12-05');
  assert.equal(selected.calendarZone, 'Asia/Macau');
  assert.equal(selected.defaultCity.notionId, undefined);
  assert.equal(tripCalendar({ ...selected, cities, fields: { 여행기간: '2026-12-05' } }, Date.parse('2026-12-04T16:00Z')).today, '2026-12-05');
  const invalid = tripCityCalendar({ properties: { '기본 도시': relation('foreign') } }, [seoul], '2026-12-05');
  assert.equal(tripCalendar({ ...invalid, cities: [seoul], fields: {} }, Date.now()).zone, null);
});
