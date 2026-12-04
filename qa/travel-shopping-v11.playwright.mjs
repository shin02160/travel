async page => {
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b';
  const ids = [1, 2].map(i => `00000000-0000-4000-8000-00000000000${i}`);
  const uuid = n => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const counts = [['캐릭터·굿즈', 5], ['뷰티', 6], ['식품·차', 6], ['커피·차·음료', 5], ['생활·잡화', 1]];
  let index = 0, revision = 1, failed = false, expired = false, conflict = false, hold = false, releaseWrite, edge = false;
  const writes = [], checks = [], renderErrors = [];
  const check = (value, message) => { if (!value) throw new Error(message); checks.push(message); };
  const items = counts.flatMap(([category, count]) => Array.from({ length: count }, (_, i) => ({ id: uuid(++index), title: `${category} 준비 ${i + 1}`,
    version: 'v1', editable: { status: true, priority: true }, expenseIds: index === 1 ? [uuid(90)] : [],
    fields: { 상태: '예정', 분류: category, 유형: i === count - 1 ? '방문매장' : '구매품목', 우선순위: i < 2 ? '높음' : '보통', 매장: `${category} QA 매장`,
      기한: category === '뷰티' && i < 2 ? '2026-12-07' : null,
      구매예정일: i < (['캐릭터·굿즈', '뷰티'].includes(category) ? 2 : 1) ? '2026-12-07' : null,
      구매방법: '현장', 위치: '원본 위치', 추천품목: '원본 추천', 메모: '원본 메모 · 실제 결제 금액 미확인' } })));
  const foreignItem = { ...items[0], id: uuid(70), title: '다른 여행의 쇼핑', fields: { ...items[0].fields } };
  const extras = [{ ...items[0], id: uuid(80), title: '미분류 긴 이름 '.repeat(12), fields: { ...items[0].fields, 분류: null, 유형: null, 기한: null, 구매예정일: null } },
    { ...items[0], id: uuid(81), title: '옛 카테고리 항목', fields: { ...items[0].fields, 분류: '옛 분류', 기한: null, 구매예정일: null } }];
  const expenses = [{ id: uuid(90), title: 'QA 실제 결제', fields: { 분류: '쇼핑', 통화: 'KRW', '원화 확정액': 1000 } }];
  const expenseSnapshot = JSON.stringify(expenses);
  // Native confirm is intercepted only in this synthetic test to prevent the
  // CLI's modal handoff from detaching the async run before it returns results.
  await page.addInitScript(() => { window.__shoppingConfirm = false; window.__shoppingConfirmCalls = [];
    window.confirm = message => { window.__shoppingConfirmCalls.push(message); return window.__shoppingConfirm; }; });
  await page.evaluate(() => { window.__shoppingConfirm = false; window.__shoppingConfirmCalls = [];
    window.confirm = message => { window.__shoppingConfirmCalls.push(message); return window.__shoppingConfirm; }; });
  await page.clock.install({ time: new Date('2026-12-04T00:30:00Z') });
  page.on('pageerror', error => renderErrors.push(error.message));
  const expiresAt = Math.floor(Date.parse('2026-12-04T02:00:00Z') / 1000);
  await page.route('https://va.vercel-scripts.com/**', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/api/trips**', async route => {
    const request = route.request(), address = request.url(), tripId = address.split('?')[0].split('/').at(-1);
    const section = address.match(/[?&]section=([^&]+)/)?.[1];
    if (section === 'cover') return route.fulfill({ status: 404, body: '' });
    if (expired) return route.fulfill({ status: 401, json: { error: 'trip_pin_required' } });
    if (request.method() === 'PATCH') {
      const body = request.postDataJSON(); writes.push(body);
      if (hold) await new Promise(resolve => { releaseWrite = resolve; });
      if (failed) return route.fulfill({ status: 503, json: { error: 'shopping_save_failed' } });
      const row = items.find(item => item.id === address.match(/[?&]itemId=([^&]+)/)?.[1]);
      if (conflict) { row.fields.상태 = '완료'; row.version = `v${++revision}`; return route.fulfill({ status: 409, json: { error: 'shopping_conflict' } }); }
      row.fields[body.field === 'priority' ? '우선순위' : '상태'] = body.value; row.version = `v${++revision}`;
      return route.fulfill({ json: { saved: true } });
    }
    if (section === 'photos') return route.fulfill({ json: { configured: true, photos: [], expiresAt } });
    if (section) return route.fulfill({ json: { blocks: [{ id: 'qa-block', type: 'paragraph', text: '원본 본문 보존', children: [] }], fields: {}, partial: false } });
    return route.fulfill({ json: { trip: { id: tripId, title: '쇼핑 v1.1 QA', calendarZone: 'Asia/Macau', cities: [], fields: { 상태: '준비중', 여행기간: '2026-12-05 ~ 2026-12-08' } },
      sections: { schedule: [], bookings: [], budgets: [], receipts: [], expenses,
        checklist: [{ id: uuid(99), title: '일반 준비', fields: { 상태: '예정', '관리 구분': '실행 항목' } }],
        shopping: tripId === ids[1] ? [foreignItem] : [...items, ...(edge ? extras : [])] }, expiresAt } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:5186/#trip=${ids[0]}&tab=shopping`);
  const panel = page.locator('.shopping-checklist'), progress = panel.locator('.shopping-progress');
  await panel.getByRole('heading', { name: '쇼핑 체크리스트', exact: true }).waitFor();
  check(await progress.innerText().then(text => text.includes('0 / 23') && text.includes('0%')), 'Initial fixture 23 planned and zero completion');
  check(await panel.locator('.shopping-category-group').count() === 5, 'Five nonempty categories, exact source counts');
  for (const [name, total] of counts) check(await panel.getByRole('region', { name: `${name} 쇼핑`, exact: true }).locator('h3').innerText().then(text => text.includes(`0/${total}`)), `Category count ${name} ${total}`);
  check(await panel.locator('.shopping-category-group').nth(0).locator('.shopping-category-toggle').getAttribute('aria-expanded') === 'true', 'First category opens by default');
  check(await panel.locator('.shopping-category-group').nth(2).locator('.shopping-category-toggle').getAttribute('aria-expanded') === 'false', 'Later categories collapse by default');
  check(await panel.getByText('D-3', { exact: true }).count() === 2, 'Only two actual deadlines show D labels');
  const firstTitle = items[0].title;
  const firstBox = panel.getByRole('checkbox', { name: `${firstTitle} 완료`, exact: true });
  await panel.getByRole('button', { name: new RegExp(firstTitle) }).click();
  check(writes.length === 0, 'Title opens detail without writing');
  check(await panel.getByText('원본 메모 · 실제 결제 금액 미확인', { exact: true }).count() === 1, 'Original purchase memo preserved');
  check(await panel.getByRole('button', { name: 'QA 실제 결제', exact: true }).count() === 1, 'Existing expense relation displayed');
  check(await panel.locator('.shopping-detail input[type=date]').count() === 0 && await panel.locator('.shopping-detail select').count() === 1, 'Only priority has an editor; dates/category/status menu stay read only');
  await panel.getByRole('combobox', { name: `${firstTitle} 중요도`, exact: true }).selectOption('낮음');
  await panel.getByRole('status').filter({ hasText: '저장했습니다' }).waitFor();
  check(items[0].fields.우선순위 === '낮음' && writes.at(-1).field === 'priority', 'Priority is saved independently');
  await firstBox.focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('1 / 23'));
  check(items[0].fields.상태 === '완료', 'Space completion updates status and shopping progress');
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '완료', exact: true }).click();
  await firstBox.click();
  await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('0 / 23'));
  check(items[0].fields.상태 === '예정', 'Known previous state restores on undo');
  items[0].fields.상태 = '진행중'; items[0].version = `v${++revision}`;
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '미완료', exact: true }).click();
  await page.getByRole('button', { name: '새로고침', exact: true }).click(); await firstBox.waitFor();
  check(await firstBox.evaluate(element => element.indeterminate), 'Notion in-progress state renders as mixed checkbox');
  await firstBox.click(); await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('1 / 23'));
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '완료', exact: true }).click();
  await firstBox.click(); await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('0 / 23'));
  check(items[0].fields.상태 === '진행중', 'Completion undo restores known in-progress state');
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '미완료', exact: true }).click(); await firstBox.click();
  await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('1 / 23'));
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '완료', exact: true }).click();
  await page.getByRole('button', { name: '새로고침', exact: true }).click(); await firstBox.waitFor();
  const beforeCancel = writes.length;
  await page.evaluate(() => { window.__shoppingConfirm = false; }); await firstBox.click();
  check(writes.length === beforeCancel && items[0].fields.상태 === '완료' && await firstBox.isChecked(), 'Unknown undo can be cancelled without a write');
  await page.evaluate(() => { window.__shoppingConfirm = true; }); await firstBox.click();
  await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('0 / 23'));
  check(items[0].fields.상태 === '예정', 'Unknown undo explicitly confirms planned fallback');
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '미완료', exact: true }).click();
  failed = true; await firstBox.click();
  await panel.getByRole('status').filter({ hasText: '저장하지 못했습니다' }).waitFor();
  check(items[0].fields.상태 === '예정' && !(await firstBox.isChecked()), 'Failed write keeps authoritative state and error');
  failed = false; conflict = true; await firstBox.click();
  await panel.getByRole('status').filter({ hasText: '다른 곳에서 변경' }).waitFor();
  check(items[0].fields.상태 === '완료', 'Concurrent edit is refetched and conflict reported');
  conflict = false; items[0].fields.상태 = '예정'; items[0].version = `v${++revision}`;
  await page.getByRole('button', { name: '새로고침', exact: true }).click(); await firstBox.waitFor();
  hold = true; const beforeRapid = writes.length;
  await firstBox.evaluate(element => { element.click(); element.click(); });
  check(await page.getByRole('button', { name: '새로고침', exact: true }).isDisabled(), 'Header refresh disabled during mutation');
  await page.locator('.journey-group-list').getByRole('button', { name: '일정', exact: true }).click();
  await page.locator('.journey-group-list').getByRole('button', { name: '준비', exact: true }).click();
  check(await page.getByRole('button', { name: '새로고침', exact: true }).isDisabled(), 'Pending mutation lock survives tab changes');
  releaseWrite(); hold = false;
  await page.waitForFunction(() => document.querySelector('.shopping-progress')?.textContent.includes('1 / 23'));
  check(writes.length === beforeRapid + 1, 'Rapid taps produce one PATCH');
  await page.locator('.journey-group-list').getByRole('button', { name: '개요', exact: true }).click();
  check(await page.locator('.smart-preparation').innerText().then(text => text.includes('0 / 1') && text.includes('0%')), 'Shopping completion never changes travel preparation');
  check(JSON.stringify(expenses) === expenseSnapshot, 'Shopping completion never creates or changes expenses');
  await page.locator('.journey-group-list').getByRole('button', { name: '준비', exact: true }).click();
  await panel.getByRole('button', { name: /정렬·필터/ }).click();
  const dialog = page.getByRole('dialog');
  check(await page.locator('.travel-content').evaluate(element => getComputedStyle(element).overflowY === 'hidden'), 'Filter sheet locks background scroll');
  await dialog.getByRole('combobox', { name: '카테고리', exact: true }).selectOption('뷰티');
  await dialog.getByRole('combobox', { name: '유형', exact: true }).selectOption('구매품목');
  await dialog.getByRole('combobox', { name: '중요도', exact: true }).selectOption('필수');
  await dialog.getByRole('button', { name: '결과 보기', exact: true }).click();
  check(await panel.locator('.smart-checklist-title').count() === 2, 'Category/type/priority intersection returns exact rows');
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  await panel.locator('.smart-checklist-title').first().waitFor();
  check(await panel.locator('.smart-checklist-title').count() === 2, 'Filters survive refresh');
  await panel.getByRole('button', { name: /정렬·필터/ }).click(); await dialog.getByRole('button', { name: '초기화', exact: true }).click(); await page.keyboard.press('Escape');
  check(await panel.locator('.smart-checklist-heading button').evaluate(element => document.activeElement === element), 'Filter Escape restores trigger focus');
  await panel.getByRole('button', { name: '컬렉션', exact: true }).click();
  check(await panel.locator('.shopping-category-summary button').count() === 5, 'Category collection shows every nonempty category');
  await panel.locator('.shopping-category-summary').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${output}/shopping-v11-categories-mobile.png`, fullPage: true });
  await panel.getByRole('button', { name: '뷰티 6건 보기', exact: true }).click();
  check(await panel.locator('.shopping-category-group').count() === 1 && await panel.locator('.smart-checklist-title').count() === 6, 'Category summary opens its exact shopping list');
  await panel.getByRole('button', { name: /정렬·필터/ }).click(); await dialog.getByRole('button', { name: '초기화', exact: true }).click(); await dialog.getByRole('button', { name: '결과 보기', exact: true }).click();
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: `${output}/shopping-v11-list-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await panel.getByRole('button', { name: new RegExp(items[5].title) }).click();
  await page.screenshot({ path: `${output}/shopping-v11-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  items[0].fields.상태 = '취소'; items[0].version = `v${++revision}`;
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '취소', exact: true }).click();
  const cancelled = panel.getByRole('checkbox', { name: `${firstTitle} 취소 제외`, exact: true });
  await cancelled.waitFor();
  check(await cancelled.isDisabled() && await progress.innerText().then(text => text.includes('0 / 22')), 'Cancelled checkbox excluded from denominator and cannot reactivate');
  edge = true;
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  await panel.locator('.smart-checklist-chips').getByRole('button', { name: '전체', exact: true }).click();
  await panel.getByRole('button', { name: /정렬·필터/ }).click();
  await dialog.getByRole('combobox', { name: '카테고리', exact: true }).selectOption('미분류'); await dialog.getByRole('button', { name: '결과 보기', exact: true }).click();
  check(await panel.locator('.smart-checklist-title').count() === 2, 'Null and unsupported categories remain visible in unclassified');
  await panel.locator('.smart-checklist-title').first().click();
  for (const width of [320, 390, 430, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('.travel-content').scrollWidth <= document.querySelector('.travel-content').clientWidth + 1), `No horizontal overflow ${width}`);
  }
  check(await panel.locator('aside .shopping-detail').isVisible(), 'Wide PC uses list/detail split');
  await page.screenshot({ path: `${output}/shopping-v11-stress-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = element.scrollHeight; });
  const last = await panel.locator('.smart-checklist-title').last().boundingBox(), dock = await page.locator('.journey-group-list').boundingBox();
  check(last.y + last.height <= dock.y + 1, 'Last shopping control clears the mobile dock');
  await page.goto(`http://127.0.0.1:5186/#trip=${ids[1]}&tab=shopping`);
  await panel.getByRole('checkbox', { name: '다른 여행의 쇼핑 완료', exact: true }).waitFor();
  check(await panel.locator('.smart-checklist-title').count() === 1, 'Trip switch isolates items and filter state');
  expired = true;
  await panel.getByRole('checkbox', { name: '다른 여행의 쇼핑 완료', exact: true }).click();
  await page.getByRole('button', { name: '여행 열기', exact: true }).waitFor();
  check(foreignItem.fields.상태 === '예정', 'Expired PIN rejects shopping write and returns to PIN form');
  check(writes.every(body => ['status', 'priority'].includes(body.field) && Object.keys(body).sort().join(',') === 'field,value,version'), 'Client sends only explicitly allowed changes');
  check(renderErrors.length === 0, 'No React render exceptions');
  return { passed: checks.length, checks, writes: writes.length };
}
