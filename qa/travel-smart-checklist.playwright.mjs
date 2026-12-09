async page => {
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b';
  const tripId = '00000000-0000-4000-8000-000000000001';
  const expiresAt = Math.floor(Date.parse('2026-12-04T03:00:00Z') / 1000);
  const trip = { id: tripId, title: '여행 준비 QA', calendarZone: 'Asia/Seoul', cities: [], fields: { 상태: '준비중', 여행지: 'QA 도시', 여행기간: '2026-12-05 ~ 2026-12-08' } };
  let version = 1, fail = false, pinExpired = false, writes = 0, delay = false;
  const renderErrors = [];
  page.on('pageerror', error => renderErrors.push(error.message));
  const checks = []; const check = (condition, label) => { if (!condition) throw new Error(label); checks.push(label); };
  const row = (i, title, fields = {}, extra = {}) => ({ id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, title,
    version: String(version), editable: { status: true, priority: true, packed: true }, parentIds: [], fields: { 상태: '예정', '관리 구분': '실행 항목', 우선순위: '보통', ...fields }, ...extra });
  const rows = Array.from({ length: 5 }, (_, i) => row(i + 1, `기존 완료 준비 ${i + 1}`, { 상태: '완료' }));
  rows.push(row(6, '항공편 예약 최종 확인', { 우선순위: '높음', 기한: '2026-12-05', 분류: '예약' }),
    row(7, '호텔 택배 도착 확인 및 셀프선반 수령', { 상태: '진행중', 우선순위: '높음', '관리 구분': '택배·수령', 기한: '2026-12-07', 분류: '기타' }, { hasChildren: true }),
    row(8, '입국 서류와 체류허가증 보관', { 기한: '2026-12-05', 단계: '여행중', 분류: '서류', 메모: '원본 메모 보존 확인' }),
    row(9, '준비물 전용 완료 체크', { 상태: '완료', '준비 완료': false, 분류: '준비물' }),
    row(10, '현지 도착 후 통신 연결 확인', { 우선순위: null, 기한: '2026-12-05', 분류: '기타' }));
  rows.push(...Array.from({ length: 4 }, (_, i) => row(i + 11, `수령 상품 ${i + 1}`, { '관리 구분': '택배·수령', 분류: '기타', 메모: '원문 배송 예상일 미확인' }, { parentIds: [rows[6].id] })));
  rows.push(...Array.from({ length: 3 }, (_, i) => row(i + 15, `식당 후보 ${i + 1}`, { '관리 구분': '맛집·카페 후보' })));
  rows.push(row(18, '관리 구분 없는 기존 항목 · 廣州上海'.repeat(8), { '관리 구분': null }));
  const sections = { checklist: rows, schedule: [], bookings: [], shopping: [], budgets: [], expenses: [], receipts: [] };
  await page.clock.install({ time: new Date('2026-12-04T01:00:00Z') });
  await page.route('https://va.vercel-scripts.com/**', route => route.fulfill({ body: '', contentType: 'application/javascript' }));
  await page.route('**/api/weather**', route => route.fulfill({ status: 503, json: { error: 'qa_no_weather' } }));
  await page.route('**/api/trips**', async route => {
    const req = route.request(); const address = req.url(); const section = address.match(/[?&]section=([^&]+)/)?.[1];
    if (req.method() === 'PATCH') {
      writes++;
      if (delay) await page.waitForTimeout(200);
      if (pinExpired) return route.fulfill({ status: 401, json: { error: 'trip_pin_required' } });
      if (fail) return route.fulfill({ status: 502, json: { error: 'checklist_save_failed' } });
      const payload = req.postDataJSON(); const item = rows.find(row => row.id === address.match(/[?&]itemId=([^&]+)/)?.[1]);
      if (item.hasChildren && payload.value === '완료') return route.fulfill({ status: 409, json: { error: 'checklist_parent_confirmation_required' } });
      item.fields[payload.field === 'priority' ? '우선순위' : payload.field === 'packed' ? '준비 완료' : '상태'] = payload.value;
      if (payload.field !== 'priority') item.fields.완료일 = payload.value === '완료' || payload.value === true ? '2026-12-04' : null;
      for (const row of rows) row.version = String(++version);
      return route.fulfill({ json: { saved: true } });
    }
    if (section === 'photos') return route.fulfill({ json: { photos: [], configured: true, expiresAt } });
    if (section === 'cover') return route.fulfill({ status: 404, body: '' });
    if (pinExpired) return route.fulfill({ status: 401, json: { error: 'trip_pin_required' } });
    if (section) return route.fulfill({ json: { blocks: [{ id: 'qa', type: 'paragraph', text: '원본 세부 내용 보존 · 상품 표시 금액 ¥288.19 · 실제 결제 금액 미확인', children: [] },
      ...Array.from({ length: 5 }, (_, i) => ({ id: `todo-${i}`, type: 'to_do', text: `실제 원본 절차 ${i + 1}`, checked: i < 2, children: [] }))], partial: false } });
    return route.fulfill({ json: { trip, sections, expiresAt } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:5186/#trip=${tripId}&tab=checklist`);
  const workspace = page.locator('.smart-checklist');
  await workspace.getByRole('heading', { name: '체크리스트', exact: true }).waitFor();
  check(await workspace.locator('.smart-preparation').innerText().then(text => text.includes('60%') && text.includes('필수 미완료 2건')), 'Preparation uses top-level execution denominator 6/10 by status, independent of packing');
  check(await workspace.locator('.smart-checklist-list:visible > li').count() === 14, 'Default includes all roots and candidates');
  await workspace.locator('.smart-checklist-chips').last().getByRole('button', { name: '미완료', exact: true }).click();
  check(await workspace.getByText('D-1', { exact: true }).count() === 3, 'Local date deadline labels are D-1');
  check(await workspace.getByText('미분류', { exact: true }).count() >= 1, 'Legacy records remain visible');
  const flight = workspace.getByRole('button', { name: /항공편 예약 최종 확인/ });
  const sizing = await flight.evaluate(element => ({ title: parseFloat(getComputedStyle(element.querySelector('strong')).fontSize),
    meta: parseFloat(getComputedStyle(element.querySelector('.smart-checklist-meta')).fontSize), height: element.closest('.smart-checklist-row').getBoundingClientRect().height,
    touch: element.parentElement.querySelector('label').getBoundingClientRect().width }));
  check(sizing.title >= 15 && sizing.meta >= 12, 'Compact typography retains readable 15+/12+px sizes');
  check(sizing.height >= 64 && sizing.height <= 88, 'Single-line checklist row stays within 64-88px');
  check(sizing.touch >= 44, 'Checkbox label preserves 44px touch target');
  const before = writes;
  await flight.click();
  await workspace.getByRole('heading', { name: '항공편 예약 최종 확인' }).waitFor();
  check(writes === before, 'Title expands details without completion write');
  await flight.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
  check(writes === before && await flight.getAttribute('aria-expanded') === 'true', 'Enter toggles details without completion write');
  await workspace.getByRole('combobox', { name: '항공편 예약 최종 확인 중요도' }).selectOption('낮음');
  await page.waitForFunction(() => document.querySelector('.smart-checklist-feedback')?.textContent.includes('저장했습니다'));
  check(rows[5].fields.우선순위 === '낮음', 'Priority update saved and refetched');
  const packing = workspace.getByRole('checkbox', { name: '준비물 전용 완료 체크 완료', exact: true });
  check(!(await packing.isChecked()), 'Packing completion does not OR general status');
  await packing.focus(); await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('.smart-preparation')?.textContent.includes('60%'));
  check(rows[8].fields['준비 완료'] === true && rows[8].fields.상태 === '완료', 'Space changes only packing checkbox');
  check(rows[8].fields.완료일 === '2026-12-04', 'Completion date returned from mock server');
  await workspace.locator('.smart-checklist-completed summary').click();
  await workspace.getByRole('checkbox', { name: '준비물 전용 완료 체크 완료', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.smart-preparation')?.textContent.includes('60%'));
  check(rows[8].fields['준비 완료'] === false, 'Packing undo refetches state');
  check(rows[8].fields.완료일 === null, 'Undo removes completion date');
  await workspace.getByRole('checkbox', { name: '호텔 택배 도착 확인 및 셀프선반 수령 완료', exact: true }).click();
  await workspace.getByRole('status').filter({ hasText: '상위 항목' }).waitFor();
  check(rows[6].fields.상태 === '진행중', 'Parent cannot complete before final receipt confirmation');
  fail = true;
  await workspace.getByRole('checkbox', { name: '입국 서류와 체류허가증 보관 완료', exact: true }).click();
  await workspace.getByRole('status').filter({ hasText: '저장하지 못했습니다' }).waitFor();
  check(rows[7].fields.상태 === '예정', 'Failed save preserves source state and reports failure');
  fail = false; delay = true;
  const writesBeforeRapidClick = writes;
  await workspace.getByRole('checkbox', { name: '항공편 예약 최종 확인 완료', exact: true }).evaluate(element => { element.click(); element.click(); });
  check(await page.getByRole('button', { name: '새로고침', exact: true }).isDisabled(), 'Refresh disabled during mutation');
  await page.waitForFunction(() => document.querySelector('.smart-preparation')?.textContent.includes('70%'));
  check(writes === writesBeforeRapidClick + 1, 'Rapid completion clicks produce one mutation');
  delay = false;
  await workspace.getByRole('button', { name: /정렬·필터/ }).click();
  const dialog = page.getByRole('dialog');
  check(await page.locator('.travel-content').evaluate(element => getComputedStyle(element).overflowY === 'hidden'), 'Filter sheet blocks background scrolling');
  await dialog.getByRole('combobox', { name: '관리 구분', exact: true }).selectOption('맛집·카페 후보');
  await dialog.getByRole('button', { name: /결과 보기/ }).click();
  check(await workspace.locator('.smart-candidate-title').count() === 3, 'Candidates have a separate filter');
  await page.getByRole('button', { name: '새로고침', exact: true }).click();
  await workspace.getByText('식당 후보 1', { exact: true }).waitFor();
  check(await workspace.locator('.smart-candidate-title').count() === 3, 'Refresh preserves filters');
  await workspace.getByRole('button', { name: /정렬·필터/ }).click();
  await dialog.getByRole('button', { name: '초기화', exact: true }).click();
  await page.keyboard.press('Escape');
  check(!(await dialog.isVisible()), 'Filter sheet supports Escape');
  check(await page.locator('.smart-checklist-heading button').evaluate(element => document.activeElement === element), 'Filter sheet restores focus');
  await workspace.locator('.smart-checklist-chips').last().getByRole('button', { name: '미완료', exact: true }).click();
  await workspace.getByRole('button', { name: /호텔 택배 도착 확인 및 셀프선반 수령/ }).click();
  check(await workspace.getByRole('heading', { name: '상품 수령 0/4' }).count() === 1, 'Parcel children shown only inside detail');
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = element.scrollHeight; });
  const last = await workspace.locator('.smart-checklist-completed summary').boundingBox();
  const dock = await page.locator('.journey-group-list').boundingBox();
  check(last.y + last.height <= dock.y + 1, 'Last checklist control clears the mobile dock');
  await page.locator('.travel-content').evaluate(element => { element.scrollTop = 0; });
  await page.screenshot({ path: `${output}/smart-checklist-mobile.png`, fullPage: true });
  for (const width of [320, 390, 430, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(50);
    const layout = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth,
      content: document.querySelector('.travel-content').scrollWidth, client: document.querySelector('.travel-content').clientWidth }));
    check(layout.scroll <= layout.width + 1 && layout.content <= layout.client + 1, `No horizontal overflow ${width}`);
  }
  check(await workspace.locator('aside .smart-checklist-detail').isVisible(), 'Wide PC separates list and detail');
  await page.screenshot({ path: `${output}/smart-checklist-desktop.png`, fullPage: true });
  await page.reload();
  await workspace.locator('aside .smart-checklist-detail').waitFor();
  check(await workspace.locator('aside h3').innerText() === '호텔 택배 도착 확인 및 셀프선반 수령', 'Selected detail persists after reload');
  check(await workspace.locator('aside').getByText('절차 진행률 2/5 · 원본 읽기 전용', { exact: true }).count() === 1, 'Procedure progress remains independent and read only');
  for (let i = 1; i <= 4; i++) {
    await workspace.getByRole('checkbox', { name: `수령 상품 ${i} 완료`, exact: true }).click();
    await workspace.getByRole('heading', { name: `상품 수령 ${i}/4`, exact: true }).waitFor();
  }
  check(await workspace.locator('.smart-preparation').innerText().then(text => text.includes('70%')), 'Child receipt does not inflate preparation denominator');
  await workspace.getByRole('checkbox', { name: '호텔 택배 도착 확인 및 셀프선반 수령 완료', exact: true }).click();
  await workspace.getByRole('status').filter({ hasText: '상위 항목' }).waitFor();
  check(rows[6].fields.상태 === '진행중', 'All children complete never auto completes parent');
  check(await workspace.locator('aside').getByText(/실제 결제 금액 미확인/).count() === 1, 'Unverified payment and original memo retained');
  await page.locator('.journey-group-list').getByRole('button', { name: '개요', exact: true }).click();
  await page.getByRole('region', { name: '준비 요약', exact: true }).waitFor();
  check(await page.locator('.smart-preparation').innerText().then(text => text.includes('70%') && text.includes('7 / 10')), 'Overview and preparation share the same updated denominator');
  await page.locator('.journey-group-list').getByRole('button', { name: '준비', exact: true }).click();
  await workspace.getByRole('heading', { name: '체크리스트', exact: true }).waitFor();
  pinExpired = true;
  await workspace.getByRole('checkbox', { name: '입국 서류와 체류허가증 보관 완료', exact: true }).click();
  await page.getByRole('button', { name: '여행 열기', exact: true }).waitFor();
  check(rows[7].fields.상태 === '예정', 'Expired PIN rejects mutation');
  check(renderErrors.length === 0, 'No React render exceptions');
  return { passed: checks.length, checks, writes };
}
