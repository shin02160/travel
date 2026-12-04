async page => {
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b';
  const ids = [1, 2].map(n => `00000000-0000-4000-8000-00000000000${n}`);
  const blockId = n => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const todo = (n, text, checked, children = []) => ({ id: blockId(n), type: 'to_do', text, checked, children, version: 'v1' });
  const blocks = [
    { id: blockId(10), type: 'heading_2', text: '여행 전 준비', children: [] },
    todo(1, '여권 확인', false), todo(2, '충전기 준비', true),
    todo(3, '가방 준비', false, [todo(4, '보조 가방 확인', true)]),
    { ...todo(5, '갱신 정보 없는 기존 항목', false), version: null },
    { id: blockId(11), type: 'paragraph', text: '기존 안내 메모 · 廣州上海'.repeat(12), children: [] },
  ];
  const other = [todo(6, '다른 여행의 준비물', false)];
  let version = 1, writes = 0, failed = false, conflict = false, expired = false, hold = false, releaseWrite;
  const checks = [], exceptions = [];
  const check = (value, title) => { if (!value) throw new Error(title); checks.push(title); };
  const all = entries => entries.flatMap(block => [block, ...all(block.children ?? [])]);
  page.on('pageerror', error => exceptions.push(error.message));
  await page.clock.install({ time: new Date('2026-12-04T04:00:00Z') });
  const expiresAt = Math.floor(Date.parse('2026-12-04T05:00:00Z') / 1000);
  await page.route('https://va.vercel-scripts.com/**', route => route.fulfill({ body: '', contentType: 'application/javascript' }));
  await page.route('**/api/trips**', async route => {
    const request = route.request(), url = request.url();
    const tripId = url.split('?')[0].split('/').at(-1);
    const section = url.match(/[?&]section=([^&]+)/)?.[1];
    if (section === 'cover') return route.fulfill({ status: 404, body: '' });
    if (expired) return route.fulfill({ status: 401, json: { error: 'trip_pin_required' } });
    if (request.method() === 'PATCH') {
      writes++;
      if (hold) await new Promise(resolve => { releaseWrite = resolve; });
      if (failed) return route.fulfill({ status: 503, json: { error: 'packing_save_failed' } });
      const body = request.postDataJSON(); const item = all(tripId === ids[0] ? blocks : other).find(block => block.id === body.blockId);
      if (conflict) { item.checked = true; item.version = `v${++version}`; return route.fulfill({ status: 409, json: { error: 'packing_conflict' } }); }
      item.checked = body.checked; item.version = `v${++version}`;
      return route.fulfill({ json: { saved: true } });
    }
    if (section === 'packing') return route.fulfill({ json: { sourceId: blockId(20), blocks: tripId === ids[0] ? blocks : other, partial: false, expiresAt } });
    if (section === 'photos') return route.fulfill({ json: { photos: [], configured: true, expiresAt } });
    if (section) return route.fulfill({ json: { blocks: [], partial: false } });
    return route.fulfill({ json: { trip: { id: tripId, title: '간편 체크리스트 QA', cities: [], calendarZone: 'Asia/Seoul', fields: { 상태: '준비중', 여행기간: '2026-12-05 ~ 2026-12-08' } },
      sections: { schedule: [], bookings: [], budgets: [], expenses: [], receipts: [], checklist: [], shopping: [] }, expiresAt } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:5186/#trip=${ids[0]}&tab=packing`);
  const region = page.getByRole('region', { name: '간편 체크리스트', exact: true });
  const passport = region.getByRole('checkbox', { name: '여권 확인', exact: true });
  await passport.waitFor();
  check(await region.locator('.packing-progress').innerText().then(text => text.includes('2 / 5')), 'Existing checked states and nested progress loaded');
  check(await region.getByRole('checkbox', { name: '갱신 정보 없는 기존 항목', exact: true }).isDisabled(), 'Versionless legacy item is explicitly read only');
  await passport.focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.packing-feedback')?.textContent.includes('저장했습니다'));
  check(blocks[1].checked && await passport.isChecked(), 'Space completion saves and refetches Notion boolean');
  await passport.click();
  await page.waitForFunction(() => document.querySelector('[aria-label="여권 확인"]').checked === false);
  check(!blocks[1].checked, 'Completion can be undone');
  await region.getByRole('checkbox', { name: '가방 준비', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="가방 준비"]').checked);
  check(blocks[3].checked && blocks[3].children[0].checked, 'Parent toggle preserves nested item state');
  failed = true;
  await passport.click();
  await region.getByRole('status').filter({ hasText: '저장하지 못했습니다' }).waitFor();
  check(!blocks[1].checked && !(await passport.isChecked()), 'Denied save reports error and restores authoritative source');
  failed = false; conflict = true;
  await passport.click();
  await region.getByRole('status').filter({ hasText: '다른 곳에서 변경' }).waitFor();
  check(await passport.isChecked(), 'Concurrent edit reports conflict and displays latest Notion state');
  conflict = false; hold = true;
  const previousWrites = writes;
  await passport.evaluate(element => { element.click(); element.click(); });
  check(await page.getByRole('button', { name: '새로고침', exact: true }).isDisabled(), 'Global refresh blocked during packing save');
  check(await region.getByRole('button', { name: '다시 불러오기', exact: true }).isDisabled(), 'Local refresh blocked during save');
  await page.locator('.journey-group-list').getByRole('button', { name: '일정', exact: true }).click();
  await page.locator('.journey-group-list').getByRole('button', { name: '준비', exact: true }).click();
  check(await page.getByRole('button', { name: '새로고침', exact: true }).isDisabled(), 'Pending write stays locked across tab changes');
  releaseWrite(); hold = false;
  await passport.waitFor();
  await page.waitForFunction(() => !document.querySelector('[aria-label="여권 확인"]').checked);
  check(writes === previousWrites + 1, 'Rapid clicks and tab remount issue one write');
  check(!blocks[1].checked && !(await passport.isChecked()), 'Remounted tab reads latest saved state');
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  await passport.waitFor();
  check(!(await passport.isChecked()), 'Header refresh preserves saved state');
  for (const width of [320, 390, 430, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('.travel-content').scrollWidth <= document.querySelector('.travel-content').clientWidth + 1), `No overflow ${width}`);
  }
  await page.screenshot({ path: `${output}/packing-edit-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = element.scrollHeight; });
  const reload = await region.getByRole('button', { name: '다시 불러오기' }).boundingBox();
  const dock = await page.locator('.journey-group-list').boundingBox();
  check(reload.y + reload.height <= dock.y + 1, 'Last control clears mobile dock');
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: `${output}/packing-edit-mobile.png`, fullPage: true });
  await page.goto(`http://127.0.0.1:5186/#trip=${ids[1]}&tab=packing`);
  await region.getByRole('checkbox', { name: '다른 여행의 준비물', exact: true }).waitFor();
  check(await passport.count() === 0, 'Trip switch never displays another trip packing tree');
  expired = true;
  await region.getByRole('checkbox', { name: '다른 여행의 준비물', exact: true }).click();
  await page.getByRole('button', { name: '여행 열기', exact: true }).waitFor();
  check(!other[0].checked, 'Expired PIN prevents save and returns to PIN form');
  check(exceptions.length === 0, 'No React render exceptions');
  return { passed: checks.length, checks, writes };
}
