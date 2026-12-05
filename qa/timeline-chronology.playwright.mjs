// All travel/API records are synthetic; source writes and external traffic blocked.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = 'http://127.0.0.1:5185', output = '/tmp/travel-timeline-chronology-qa';
await mkdir(output, { recursive: true });
const tripId = '00000000-0000-4000-8000-000000000001', day = '2026-12-05';
const event = (id, title, time, routeOrder = null, type = '관광') => ({ id, title, routeOrder,
  fields: { 구분: type, 진행상태: '예정', 장소: title }, date: { start: time ? `${day}T${time}:00+08:00` : day },
  coordinates: { lat: 22.15 + id.length * .001, lng: 113.55 }, bookingIds: [] });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await page.clock.install({ time: new Date('2026-12-05T08:00:00Z') });
    const errors = [], writes = [];
    let rows = [event('show', '공연', '18:00', 10, '공연'), event('hitouch', '하이터치', '21:45', 20, '공연'), event('unknown', '시간 미정 방문', null, 30)];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (route.request().method() !== 'GET') { writes.push(route.request().method()); return route.abort(); }
      if (url.searchParams.has('section')) return route.fulfill({ json: { configured: false, photos: [], blocks: [], fields: {} } });
      return route.fulfill({ json: { expiresAt: Math.floor(Date.now() / 1000) + 1800,
        trip: { id: tripId, title: '시간순 QA 여행', calendarZone: 'Asia/Macau',
          fields: { 여행기간: `${day} ~ 2026-12-06`, 상태: '여행중', 여행지: '마카오' } },
        sections: { schedule: rows, bookings: [], checklist: [], shopping: [], budgets: [], expenses: [], receipts: [] } } });
    });
    const timelineIds = () => page.locator('.schedule-stop-list').first().locator(':scope > li').evaluateAll(items => items.map(item => item.dataset.groupId ?? item.dataset.eventId));
    await page.goto(`${base}/#trip=${tripId}&tab=schedule`);
    await page.locator('.schedule-timeline').waitFor();
    assert.deepEqual(await timelineIds(), ['show', 'hitouch', 'unknown']);
    // New source rows have no route order and are returned after existing rows.
    rows.push(event('immigration', '입국심사', '11:23'), event('meal', '식사', '16:50', null, '식사'), event('transfer', '공항 → 호텔', '12:00', null, '이동'));
    await page.reload(); await page.locator('.schedule-timeline').waitFor();
    assert.deepEqual(await timelineIds(), ['immigration', 'transfer', 'meal', 'show', 'hitouch', 'unknown']);
    const summaryTimes = await page.locator('.schedule-stop-list').first().locator(':scope > li summary').allTextContents();
    assert.match(summaryTimes[0], /11:23/); assert.match(summaryTimes[2], /16:50/); assert.match(summaryTimes[3], /18:00/);
    assert.match(summaryTimes.at(-1), /시간 미정/);
    await page.screenshot({ path: `${output}/timeline-${width}.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.getByRole('button', { name: '동선 지도', exact: true }).click();
    await page.getByRole('list', { name: '동선 방문 순서' }).waitFor();
    const mapIds = await page.locator('.route-visit-list > li').evaluateAll(items => items.map(item => item.dataset.groupId));
    assert.deepEqual(mapIds, ['show', 'hitouch', 'unknown', 'immigration', 'meal']);
    assert.deepEqual(await page.locator('.route-list-number').allTextContents(), ['1', '2', '3', '•', '•']);
    assert.equal(await page.locator('.route-records article').count(), 1);
    await page.getByRole('button', { name: '타임라인', exact: true }).click();
    assert.deepEqual(await timelineIds(), ['immigration', 'transfer', 'meal', 'show', 'hitouch', 'unknown']);
    await page.reload(); await page.locator('.schedule-timeline').waitFor();
    assert.deepEqual(await timelineIds(), ['immigration', 'transfer', 'meal', 'show', 'hitouch', 'unknown']);
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: new unnumbered 11:23/16:50 rows, consistent transfer order, refresh, unchanged explicit map chain, map/timeline switch, no source writes`);
    await page.close();
  }
} finally { await browser.close(); }
