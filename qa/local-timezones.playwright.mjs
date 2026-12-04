// Run against scripts/journey-phase1-qa.mjs. All data is synthetic and API calls
// are intercepted; no production session, PIN, environment or Notion write is used.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.LOCAL_TIME_QA_URL ?? 'http://127.0.0.1:5185';
const output = process.env.LOCAL_TIME_QA_OUTPUT ?? '/tmp/travel-local-timezone-qa';
await mkdir(output, { recursive: true });
const id = '00000000-0000-4000-8000-000000000001';
const trip = { id, title: '현지 시간 회귀 QA', calendarZone: 'Asia/Macau',
  cities: [{ id: 'MO_MACAU', name: '마카오', zone: 'Asia/Macau' }, { id: 'CN_GUANGZHOU', name: '광저우', zone: 'Asia/Shanghai' }],
  fields: { 여행기간: '2026-12-05 ~ 2026-12-08', 상태: '준비중', 여행지: '마카오 · 광저우' } };
const row = (id, title, start, place, end = null) => ({ id, title, activity: title,
  fields: { 일시: [start, end].filter(Boolean).join(' ~ '), 장소: place, 구분: '공연', 진행상태: '예정' },
  date: { start, end, timeZone: null }, bookingIds: [], coordinates: { lat: 22.15, lng: 113.55 } });
const schedule = [
  row('departure', '인천 출발', '2026-12-04T23:30:00Z', '인천국제공항(ICN)'),
  row('arrival', '마카오 도착', '2026-12-05T03:30:00Z', '마카오 국제공항(MFM)'),
  row('ticket', '티켓 교환', '2026-12-05T06:00:00Z', 'Broadway Theatre, Macau'),
  row('entrance', '사운드체크 입장', '2026-12-05T07:15:00Z', 'Broadway Theatre, Macau'),
  row('soundcheck', '사운드체크 관람', '2026-12-05T07:45:00Z', 'Broadway Theatre, Macau'),
  row('admission', '본 공연 입장', '2026-12-05T09:00:00Z', 'Broadway Theatre, Macau'),
  row('concert', '본 공연 시작', '2026-12-05T10:00:00Z', 'Broadway Theatre, Macau'),
  row('unknown', '하이터치 종료 미정', '2026-12-05', 'Broadway Theatre, Macau'),
];
const booking = { id: 'booking', title: '인천 → 마카오 QA 항공', location: '인천(ICN) → 마카오(MFM)',
  fields: { 예약유형: '항공', 예약상태: '확정', 이용일: '2026-12-04T23:30:00Z ~ 2026-12-05T03:30:00Z' },
  briefing: { useDate: { start: '2026-12-04T23:30:00Z', end: '2026-12-05T03:30:00Z', timeZone: null }, location: '인천(ICN) → 마카오(MFM)' } };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  for (const timezoneId of ['Asia/Seoul', 'Asia/Macau', 'America/Los_Angeles']) {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ timezoneId, viewport: { width, height: 1000 } });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        const data = url.searchParams.get('section') === 'bookings'
          ? { fields: { 취소기한: '2026-12-04T06:00:00Z', 장소: 'Macau' }, dateFields: { 취소기한: { start: '2026-12-04T06:00:00Z', timeZone: 'Asia/Macau' } } }
          : url.searchParams.get('section') ? { photos: [], configured: false } : { trip,
            sections: { schedule, bookings: [booking], budgets: [], expenses: [], checklist: [], shopping: [], receipts: [] } };
        return route.fulfill({ json: { ...data, expiresAt: Math.floor(Date.now() / 1000) + 1800 } });
      });
      const navigate = tab => page.goto(`${base}/#trip=${id}&tab=${tab}`);
      await navigate('schedule');
      await page.locator('.schedule-stop').first().waitFor();
      for (let pass = 0; pass < 2; pass++) {
        for (const [title, clock] of [['인천 출발', '08:30'], ['마카오 도착', '11:30'], ['티켓 교환', '14:00'], ['사운드체크 입장', '15:15'], ['사운드체크 관람', '15:45'], ['본 공연 입장', '17:00'], ['본 공연 시작', '18:00'], ['하이터치 종료 미정', '시간 미정']]) {
          const card = page.locator('.schedule-stop').filter({ hasText: title });
          assert.ok((await card.locator('summary').first().innerText()).includes(clock), `${timezoneId}/${width}/${title}`);
        }
        assert.ok((await page.locator('.schedule-day-heading').first().innerText()).includes('2026-12-05'));
        if (!pass) { await page.reload(); await page.locator('.schedule-stop').first().waitFor(); }
      }
      const ticket = page.locator('.schedule-stop').filter({ hasText: '티켓 교환' });
      await ticket.locator('summary').first().click();
      assert.ok((await ticket.locator('.schedule-event-details').innerText()).includes('2026-12-05 14:00'));
      if (timezoneId === 'Asia/Seoul') await page.screenshot({ path: `${output}/schedule-${width}.png`, fullPage: true });
      await navigate('today&date=2026-12-05');
      await page.locator('.travel-today .schedule-stop').first().waitFor();
      assert.ok((await page.locator('.travel-today .schedule-stop').filter({ hasText: '티켓 교환' }).locator('summary').first().innerText()).includes('14:00'));
      await navigate('overview');
      await page.locator('.travel-overview-bookings').waitFor();
      const overview = await page.locator('.travel-overview-bookings').innerText();
      assert.ok(overview.includes('2026-12-05 08:30 (Asia/Seoul) ~ 2026-12-05 11:30 (Asia/Macau)'));
      await navigate('bookings');
      await page.locator('.journey-booking-summary').waitFor();
      assert.ok((await page.locator('.journey-booking-summary').innerText()).includes('08:30 (Asia/Seoul)'));
      assert.ok((await page.locator('.journey-booking-summary').innerText()).includes('11:30 (Asia/Macau)'));
      await page.getByRole('button', { name: /QA 항공 상세/ }).click();
      await page.getByText('2026-12-04 14:00', { exact: true }).waitFor();
      assert.deepEqual(errors, []);
      console.log(`PASS ${timezoneId} ${width}px: schedule/today/detail/overview/booking/reload`);
      await context.close();
    }
  }
} finally { await browser.close(); }
