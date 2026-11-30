import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScheduleTimeline } from '../src/scheduleTimelineModel.js';
import { dayBriefing } from '../src/travelPlanning.js';
import { visitPlanning } from '../server/travelPlanning.js';
import { canExportTravel, renderOfflineTravel, travelSummaryFilename } from '../src/offlineTravel.js';

const now = Date.parse('2026-12-05T00:00Z');
const row = (id, title, order) => ({ id, title, routeOrder: order, date: { start: '2026-12-05' },
  fields: { 일시: '2026-12-05', 장소: title, 진행상태: '예정' }, coordinates: { lat: 22, lng: 113 } });
const data = rows => ({ expiresAt: now / 1000 + 60, trip: { title: '여행', fields: { 여행기간: '2026-12-05 ~ 2026-12-08' }, calendarZone: 'Asia/Seoul' },
  sections: { schedule: rows, bookings: [] } });

test('optional visit fields preserve authored text, reject unsafe URLs and truncated relations', () => {
  const text = plain_text => ({ type: 'rich_text', rich_text: [{ plain_text }] });
  const p = visitPlanning({ '계획 구분': { type: 'select', select: { name: '후보' } }, 영업시간: text(' 10:00–18:00 '),
    '예상 비용': text('CNY 30'), 소요시간: { type: 'number', number: 20 }, '안내 출처': { type: 'url', url: 'javascript:alert(1)' },
    '대체 대상': { type: 'relation', relation: [{ id: 'other' }], has_more: true } });
  assert.equal(p.planKind, 'candidate'); assert.equal(p.visitInfo.hours, '10:00–18:00');
  assert.equal(p.visitInfo.cost, 'CNY 30'); assert.equal(p.visitInfo.duration, null);
  assert.equal(p.visitInfo.source, null); assert.deepEqual(p.alternativeForIds, []);
  assert.equal(visitPlanning({}).planKind, 'confirmed');
  for (const url of ['http://example.com', 'https://u:p@example.com', 'https://example.com:123']) {
    assert.equal(visitPlanning({ '안내 출처': { type: 'url', url } }).visitInfo.source, null);
  }
});

test('candidates cannot break facility grouping, route numbering, segments or next visit', () => {
  const rows = [row('a', '시설 A', 10), { ...row('c', '후보', 15), planKind: 'candidate' }, row('a2', '시설 A', 20),
    { ...row('alt', '대체', 25), planKind: 'alternative' }, row('b', '시설 B', 30)];
  const t = buildScheduleTimeline(rows, { zone: 'Asia/Seoul', now });
  assert.deepEqual(t.route.visitGroups.map(g => [g.number, g.eventIds]), [[1, ['a', 'a2']], [2, ['b']]]);
  assert.deepEqual(t.route.segments.map(s => [s.fromId, s.toId]), [['a', 'b']]);
  assert.deepEqual(t.days[0].candidates.map(x => x.id), ['c', 'alt']);
  assert.equal(t.route.rows.find(x => x.id === 'c').mapped, false);
  assert.equal(buildScheduleTimeline([rows[1]], { now }).next, null);
  assert.equal(dayBriefing(data([rows[1]]), '2026-12-05', now).next, null);
  assert.equal(buildScheduleTimeline([rows[1]], {}, '후보').days[0].candidates.length, 1);
});

test('offline HTML escapes source content and exports only allowed text without credentials or network resources', () => {
  const a = row('ID_CANARY', '</h3><script>alert(1)</script>', 10);
  a.note = '메모 <img src=x onerror=alert(1)>'; a.activity = '활동';
  a.sourceUrl = 'https://secret.example/?signature=URL_CANARY';
  a.visitInfo = { cost: 'CNY 30', source: 'https://external.example/' };
  const d = data([a, { ...row('alt', '대체 장소', 20), planKind: 'alternative', alternativeCondition: '비가 오면', note: '대체 메모' }]);
  d.session = 'SESSION_CANARY'; d.pin = 'PIN_CANARY'; d.photos = [{ src: 'PHOTO_CANARY' }];
  d.sections.expenses = [{ title: 'EXPENSE_CANARY' }];
  d.sections.bookings = [{ id: 'BOOKING_ID_CANARY', title: '현지 호텔', fields: { 예약유형: '숙소', 예약번호: 'BOOKING_SECRET_CANARY' }, briefing: { address: '현지 주소' } }];
  const html = renderOfflineTravel(d, { savedAt: now, lastRead: now - 60000 });
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /메모 &lt;img/); assert.match(html, /현지 주소/); assert.match(html, /대체 메모/);
  assert.match(html, /PIN 보호 없음/); assert.match(html, /2026-12-05 00:00 UTC/);
  assert.doesNotMatch(html, /(?:ID|URL|SESSION|PIN|PHOTO|EXPENSE|SECRET)_CANARY/);
  assert.doesNotMatch(html, /<script|<img|<iframe|<link|<[^>]*\s(?:href|src|onerror)=/);
  assert.match(html, /default-src 'none'/);
  assert.equal(canExportTravel(d, now), true);
  assert.equal(canExportTravel(d, now + 60000), false);
  assert.equal(canExportTravel({ ...d, expiresAt: undefined }, now), false);
  const filename = travelSummaryFilename('trip/?:\u0001');
  assert.doesNotMatch(filename, /[/:?]/);
  assert.ok([...filename].every(c => c.charCodeAt(0) >= 32));
});
