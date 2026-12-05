// Synthetic budgets and expenses only. Every API response/write is intercepted.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const base = process.env.PAYMENT_BUDGET_QA_URL ?? 'http://127.0.0.1:5185';
const output = '/tmp/travel-payment-budget-qa';
await mkdir(output, { recursive: true });
const tripId = '00000000-0000-4000-8000-000000000001', otherId = '00000000-0000-4000-8000-000000000002';
const expense = (id, method, currency, amount, posting = {}, extra = {}) => ({ id, title: id,
  fields: { 결제수단: method, 통화: currency, '현지 금액': amount, ...extra }, posting: { status: '결제완료', type: '지출', ...posting } });
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    const errors = [], writes = [];
    let budgets = { version: 1, cash: {}, card: null }, revision = '2026-12-05T00:00:00.000Z', conflict = false;
    let expenses = [expense('cash-cny', '현금', 'CNY', 120), expense('cash-refund', '현금', 'CNY', 20, { type: '환불' }),
      expense('cash-mop', '현금', 'MOP', 80), expense('card', '카드', 'CNY', 250, {}, { '원화 확정액': 50000 }),
      expense('pending', '현금', 'CNY', 999, { status: '예정' }), expense('cancelled', '현금', 'CNY', 300, { status: '취소' }),
      expense('mobile', '알리페이', 'CNY', 50)];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(base).origin) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      if (route.request().method() === 'PATCH') {
        assert.equal(url.searchParams.get('section'), 'paymentBudgets');
        assert.ok(url.pathname.endsWith(tripId));
        const body = route.request().postDataJSON();
        assert.deepEqual(Object.keys(body).sort(), ['budgets', 'version']);
        assert.equal(body.version, revision);
        writes.push(body);
        if (conflict) return route.fulfill({ status: 409, json: { error: 'payment_budget_conflict' } });
        budgets = body.budgets; revision = `2026-12-05T00:0${writes.length}:00.000Z`;
        return route.fulfill({ json: { saved: true, paymentBudgets: budgets, paymentBudgetEditable: true, paymentBudgetVersion: revision, paymentBudgetIssue: null } });
      }
      if (url.searchParams.has('section')) return route.fulfill({ json: { configured: false, photos: [] } });
      const other = url.pathname.endsWith(otherId);
      return route.fulfill({ json: { expiresAt: Math.floor(Date.now() / 1000) + 1800,
        trip: { id: other ? otherId : tripId, title: other ? '다른 여행 QA' : '결제 예산 QA', calendarZone: 'Asia/Macau',
          fields: { 여행기간: '2026-12-05 ~ 2026-12-08', 상태: '준비중', 여행지: '마카오 · 광저우', 총예산: 900000 },
          paymentBudgets: other ? { version: 1, cash: {}, card: null } : budgets, paymentBudgetEditable: true, paymentBudgetVersion: revision },
        sections: { expenses: other ? [] : expenses, budgets: [{ id: 'category-budget', title: '식비', fields: { 분류: '식비', '예산 KRW': 900000 } }],
          schedule: [], bookings: [], checklist: [], shopping: [], receipts: [] } } });
    });
    await page.goto(`${base}/#trip=${tripId}&tab=budgets`);
    await page.getByRole('button', { name: '결제 예산 설정', exact: true }).waitFor();
    const wallet = title => page.getByRole(title.startsWith('현금 ') ? 'row' : 'article', { name: title, exact: true });
    const remaining = title => wallet(title).locator('td').nth(2);
    assert.ok((await wallet('현금 CNY').innerText()).includes('미설정'));
    assert.deepEqual(await page.locator('.payment-currency-table tbody tr th strong').allTextContents(), ['CNY', 'MOP', 'HKD', 'KRW', 'JPY', 'USD']);
    assert.ok((await wallet('현금 CNY').boundingBox()).y < 850);
    assert.equal(await page.locator('.payment-krw-summary').getAttribute('open'), null);
    await page.getByRole('button', { name: '결제 예산 설정', exact: true }).click();
    await page.getByRole('spinbutton', { name: '현금 CNY 예산', exact: true }).fill('1000');
    await page.getByRole('spinbutton', { name: '현금 MOP 예산', exact: true }).fill('500');
    await page.getByRole('spinbutton', { name: '카드 원화 예산', exact: true }).fill('500000');
    await page.getByRole('button', { name: '예산 저장', exact: true }).click();
    await page.getByText('결제 예산을 저장했습니다.', { exact: true }).waitFor();
    assert.equal((await remaining('현금 CNY').innerText()).trim(), '900');
    assert.equal((await remaining('현금 MOP').innerText()).trim(), '420');
    assert.ok((await wallet('카드 · 원화').innerText()).includes('450,000 KRW'));
    await page.locator('.payment-krw-summary > summary').click();
    assert.ok((await page.locator('.journey-budget-summary').innerText()).includes('900,000'));
    await page.locator('.payment-krw-summary > summary').click();
    assert.ok((await page.locator('.payment-budgets').innerText()).includes('알리페이 1건'));
    assert.equal(writes.length, 1);
    await page.reload(); await wallet('현금 CNY').waitFor();
    assert.equal((await remaining('현금 CNY').innerText()).trim(), '900');
    assert.ok((await wallet('카드 · 원화').innerText()).includes('450,000 KRW'));
    await page.screenshot({ path: `${output}/budgets-${width}.png`, fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    // Newly posted spending is derived from source rows, not a destructive balance decrement.
    expenses = [...expenses, expense('more-cash', '현금', 'CNY', 950), expense('missing-card-rate', '카드', 'USD', 10)];
    await page.reload(); await wallet('현금 CNY').waitFor();
    assert.ok((await remaining('현금 CNY').innerText()).includes('-50'));
    assert.ok((await wallet('현금 CNY').innerText()).includes('초과'));
    assert.ok((await wallet('카드 · 원화').innerText()).includes('미정'));
    assert.equal(budgets.cash.CNY, 1000);
    // A stale save must preserve the stored configuration and display a recoverable error.
    conflict = true;
    await page.getByRole('button', { name: '결제 예산 설정', exact: true }).click();
    await page.getByRole('spinbutton', { name: '카드 원화 예산', exact: true }).fill('400000');
    await page.getByRole('button', { name: '예산 저장', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: '다른 곳에서 예산이 변경' }).waitFor();
    assert.equal(budgets.card, 500000);
    await page.getByRole('button', { name: '취소', exact: true }).click();
    await page.goto(`${base}/#trip=${otherId}&tab=budgets`);
    await page.getByRole('button', { name: '결제 예산 설정', exact: true }).waitFor();
    assert.ok((await wallet('카드 · 원화').innerText()).includes('미설정'));
    assert.equal(await page.locator('.payment-currency-table tbody tr').count(), 6);
    assert.equal((await remaining('현금 CNY').innerText()).trim(), '미설정');
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}px: setting/save, currency balances, card KRW, refunds, refresh, overspend, missing rate, conflict, trip isolation`);
    await page.close();
  }
} finally { await browser.close(); }
