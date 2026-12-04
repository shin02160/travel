// Synthetic receipt images only; all API routes are intercepted. No production
// PIN, Notion file, signed URL, or original receipt data is read or changed.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.RECEIPT_QA_URL ?? 'http://127.0.0.1:5185';
const output = '/tmp/travel-receipt-qa';
await mkdir(output, { recursive: true });
const png = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="600"><rect width="360" height="600" fill="white"/><g font-family="sans-serif" fill="#222"><text x="36" y="55" font-size="25">QA RECEIPT</text><text x="36" y="90" font-size="16">SYNTHETIC TEST ONLY</text><text x="36" y="160" font-size="18">Lunch</text><text x="250" y="160" font-size="18">12.00</text><text x="36" y="220" font-size="20">TOTAL</text><text x="250" y="220" font-size="20">12.00</text></g><path d="M36 260H324" stroke="#777" stroke-dasharray="5 5"/></svg>')).png().toBuffer();
const tripId = '00000000-0000-4000-8000-000000000001';
const receiptId = '00000000-0000-4000-8000-000000000002';
const src = index => `/api/trips/${tripId}?section=receipts&itemId=${receiptId}&file=${index}`;
const trip = { id: tripId, title: '영수증 표시 QA', calendarZone: 'Asia/Seoul', fields: { 여행기간: '2026-12-05 ~ 2026-12-08', 상태: '준비중', 여행지: '부산' } };
const receipts = [{ id: receiptId, title: '테스트 식사 영수증', fields: { 처리상태: '연결완료', '관련 지출': '식비' }, images: [
  { id: 'receipt:0', title: 'first.png', src: src(0) }, { id: 'receipt:1', title: 'second.png', src: src(1) },
  { id: 'receipt:2', title: 'unavailable.png', src: null },
] }, { id: '00000000-0000-4000-8000-000000000003', title: '첨부 없는 영수증', fields: { 처리상태: '미정리' }, images: [] }];
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    const errors = [];
    let failFirst = true;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (url.searchParams.has('file')) {
        if (url.searchParams.get('file') === '0' && failFirst) { failFirst = false; return route.fulfill({ status: 404, json: { error: 'receipt_image_not_found' } }); }
        return route.fulfill({ contentType: 'image/png', body: png });
      }
      if (url.searchParams.has('section')) return route.fulfill({ json: { photos: [], configured: false } });
      return route.fulfill({ json: { trip, expiresAt: Math.floor(Date.now() / 1000) + 1800,
        sections: { schedule: [], bookings: [], budgets: [], expenses: [], receipts, checklist: [], shopping: [] } } });
    });
    await page.goto(`${base}/#trip=${tripId}&tab=receipts`);
    const card = page.locator(`[id="record-${receiptId}"]`);
    await card.getByText('영수증 이미지를 불러오지 못했습니다.', { exact: true }).waitFor();
    assert.ok((await card.innerText()).includes('식비'));
    assert.ok((await card.innerText()).includes('연결완료'));
    await card.getByRole('button', { name: '다시 시도', exact: true }).click();
    const first = card.getByRole('button', { name: '테스트 식사 영수증 첨부 이미지 1 크게 보기', exact: true });
    await first.waitFor();
    await first.locator('img').evaluate(async image => { if (!image.complete) await new Promise(resolve => { image.onload = resolve; }); });
    assert.ok(await first.locator('img').evaluate(image => image.naturalWidth > 0));
    await first.click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await dialog.getByRole('heading', { name: 'first.png', exact: true }).waitFor();
    await dialog.getByRole('button', { name: '다음 사진', exact: true }).click();
    await dialog.getByRole('heading', { name: 'second.png', exact: true }).waitFor();
    assert.ok(await dialog.locator('img').evaluate(async image => { await image.decode(); return image.naturalWidth > 0; }));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await first.evaluate(button => button === document.activeElement), true);
    assert.equal(await page.getByText('첨부된 영수증 이미지가 없습니다.', { exact: true }).count(), 1);
    assert.ok((await card.innerText()).includes('지원하지 않는 첨부파일'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    await page.screenshot({ path: `${output}/receipts-${width}.png`, fullPage: true });
    await page.reload();
    await page.getByRole('button', { name: '테스트 식사 영수증 첨부 이미지 1 크게 보기', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: protected thumbnail, retry, multiple image lightbox, Escape/focus, empty and unsupported states, refresh`);
    await page.close();
  }
} finally { await browser.close(); }
