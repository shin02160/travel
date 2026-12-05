// Synthetic records only. All API traffic is intercepted; no source writes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = 'http://127.0.0.1:5185', output = '/tmp/travel-existing-budgets-qa';
await mkdir(output, { recursive: true });
const tripId = '00000000-0000-4000-8000-000000000001';
const expense = (id, currency, method, amount, status = '결제완료', type = '지출') => ({ id, title: id,
  fields: { 통화: currency, 결제수단: method, '현지 금액': amount }, posting: { status, type } });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [], writes = [];
    let expenses = [], hkdBudget = 110;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (route.request().method() !== 'GET') { writes.push(route.request().method()); return route.abort(); }
      if (url.searchParams.has('section')) return route.fulfill({ json: { configured: false, photos: [] } });
      return route.fulfill({ json: { expiresAt: Math.floor(Date.now() / 1000) + 1800,
        trip: { id: tripId, title: '기존 예산 QA', calendarZone: 'Asia/Macau',
          fields: { 여행기간: '2026-12-05 ~ 2026-12-08', 상태: '준비중', 여행지: '마카오 · 광저우' },
          paymentBudgets: { version: 1, cash: {}, card: null }, paymentBudgetEditable: true, paymentBudgetVersion: 'fixture-version' },
        sections: { expenses, budgets: [
          { id: 'hkd', title: `현지 예산 ${hkdBudget} HKD`, fields: { '예산 KRW': null }, nativeBudget: { currency: 'HKD', amount: hkdBudget, cash: null, card: null } },
          { id: 'mop', title: '트래블로그 예산 612 MOP', fields: { '예산 KRW': 99976 }, nativeBudget: { currency: 'MOP', amount: 612, cash: 500, card: 112 } },
        ], schedule: [], bookings: [], checklist: [], shopping: [], receipts: [] } } });
    });
    const row = currency => page.getByRole('row', { name: `통화별 ${currency}`, exact: true });
    const values = currency => row(currency).locator('td').allTextContents();
    const codes = () => page.locator('.payment-existing-budgets tbody th strong').allTextContents();
    await page.goto(`${base}/#trip=${tripId}&tab=budgets`);
    await row('MOP').waitFor();
    assert.deepEqual(await codes(), ['MOP', 'HKD']);
    assert.match((await values('MOP'))[0], /^612/);
    assert.match((await values('HKD'))[0], /^110/);
    assert.match((await row('HKD').innerText()), /결제수단 미지정/);
    assert.equal((await values('MOP'))[2], '612');
    assert.match(await page.getByRole('row', { name: '현금 MOP', exact: true }).innerText(), /500/);
    assert.match(await page.getByRole('article', { name: '카드 MOP', exact: true }).innerText(), /112 MOP/);
    assert.equal(await page.getByRole('article', { name: '카드 · 원화', exact: true }).count(), 0);
    await page.screenshot({ path: `${output}/registered-${width}.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    expenses = [expense('cash', 'MOP', '현금', 100), expense('card', 'MOP', '카드', 12),
      expense('refund', 'MOP', '현금', 20, '결제완료', '환불'), expense('hkd-spend', 'HKD', '현금', 10),
      expense('pending', 'CNY', '현금', 999, '예정')];
    await page.reload(); await row('CNY').waitFor();
    assert.deepEqual(await codes(), ['CNY', 'MOP', 'HKD']);
    assert.equal((await values('MOP'))[1], '92');
    assert.equal((await values('MOP'))[2], '520');
    assert.equal((await values('HKD'))[2], '100');
    assert.equal((await values('CNY'))[1], '0');
    assert.equal((await page.getByRole('row', { name: '현금 MOP', exact: true }).locator('td').allTextContents())[2], '420');
    assert.match(await page.getByRole('article', { name: '카드 MOP', exact: true }).innerText(), /100 MOP/);
    hkdBudget = 120;
    await page.reload(); await row('HKD').waitFor();
    assert.match((await values('HKD'))[0], /^120/);
    assert.equal((await values('HKD'))[2], '110');
    await page.screenshot({ path: `${output}/balances-${width}.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: source budgets with empty configuration, relevant currencies only, nonduplicate cash/card allocation, native spending/refund, refresh, no writes`);
    await page.close();
  }
} finally { await browser.close(); }
