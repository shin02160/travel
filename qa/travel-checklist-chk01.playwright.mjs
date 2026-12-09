async page => {
  // Synthetic fixtures only. The production diagnosis is recorded separately.
  const output = 'D:/Shin/Travel/docs/qa/chk01';
  const tripId = '00000000-0000-4000-8000-000000000001';
  const otherId = '00000000-0000-4000-8000-000000000002';
  const id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const make = (n, title, fields = {}, extra = {}) => ({ id: id(n), title, parentIds: [], version: 'v1', editable: { status: true, priority: true },
    fields: { 상태: '예정', 분류: '기타', '관리 구분': '실행 항목', ...fields }, ...extra });
  const rows = [make(1, '완료 실행', { 상태: '완료' }), make(2, '실행 준비'), make(3, '택배 확인', { '관리 구분': '택배·수령' }),
    ...Array.from({ length: 4 }, (_, i) => make(i + 4, `하위 상품 ${i + 1}`, {}, { parentIds: [id(3)] })),
    make(8, '친구 추천 · 광저우 카페·음료 茶與旅行'.repeat(2), { '관리 구분': '맛집·카페 후보', 메모: '원본 QA 추천 17개 · 중국어와 한국어 메뉴를 확인합니다.' }),
    make(9, '릴스 추천 · 광저우', { '관리 구분': '맛집·카페 후보', 메모: '원본 QA 추천 3개 · 상호 미확인 메뉴 보존' }),
    make(10, '새로운 배달 맛집', { '관리 구분': '맛집·카페 후보', 상태: '완료' }), make(11, '미지원 관리 구분', { '관리 구분': '새 값' })];
  const trip = { id: tripId, title: '완료된 여정 QA', fields: { 상태: '완료', 여행기간: '2026-12-05 ~ 2026-12-08', 여행지: 'QA 도시' }, calendarZone: 'Asia/Seoul', cities: [] };
  const checks = [], errors = [];
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  let writes = 0, bodyReads = 0, bodyMode = 'ok', detailReads = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://va.vercel-scripts.com/**', r => r.fulfill({ body: '' }));
  await page.route('**/api/weather**', r => r.fulfill({ status: 503, json: {} }));
  await page.route('**/api/trips**', async route => {
    const request = route.request(), address = request.url(), section = address.match(/[?&]section=([^&]+)/)?.[1];
    if (!['GET', 'HEAD'].includes(request.method())) { writes++; return route.fulfill({ status: 500, json: {} }); }
    if (section === 'cover') return route.fulfill({ status: 404, body: '' });
    if (section === 'photos') return route.fulfill({ json: { configured: true, photos: [], expiresAt: Math.floor(Date.now() / 1000) + 7200 } });
    if (section === 'checklist') {
      bodyReads++;
      if (bodyMode === 'fail') return route.fulfill({ status: 502, json: { error: 'notion_unavailable' } });
      if (bodyMode === 'slow') await page.waitForTimeout(800);
      const friend = address.match(/[?&]itemId=([^&]+)/)?.[1] === id(8);
      const block = (type, text, children = []) => ({ id: text, type, text, children });
      return route.fulfill({ json: { partial: bodyMode === 'partial', blocks: bodyMode === 'empty' ? [] : [
        block('heading_2', friend ? '밀크티·요거트 10 + 차·과일주스 7' : '식사 1 · 간식 1 · 디저트 1'),
        ...Array.from({ length: friend ? 17 : 3 }, (_, i) => block('to_do', `QA 추천 ${i + 1}`, [block('bulleted_list_item', '메뉴·출처·상호 미확인 원문 보존')]))] } });
    }
    detailReads++;
    const other = address.includes(otherId);
    return route.fulfill({ json: { trip: other ? { ...trip, id: otherId, title: '다른 여행 QA', fields: { ...trip.fields, 상태: '진행중' } } : trip,
      expiresAt: Math.floor(Date.now() / 1000) + 7200, sections: { checklist: other ? [make(1, '다른 여행 후보', { '관리 구분': '관광 후보' })] : rows,
        bookings: [], schedule: [], budgets: [], expenses: [], receipts: [], shopping: [] } } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:5186/#trip=${tripId}&tab=checklist`);
  const root = page.locator('.smart-checklist');
  await root.getByRole('heading', { name: '체크리스트', exact: true }).waitFor();
  check(await root.locator('.smart-candidates > li').count() === 3, 'TC02 completed trip default includes all 3 candidate records');
  check(await root.locator('.smart-preparation').innerText().then(t => t.includes('33%') && t.includes('1 / 3개 완료')), 'TC11 1/3 preparation denominator');
  check(bodyReads === 0, 'TC14 bodies are lazy');
  const management = root.getByRole('group', { name: '관리 구분 필터' });
  const chips = root.locator('.smart-management');
  await chips.getByRole('button', { name: '맛집·카페 후보', exact: true }).click();
  check(await root.locator('.smart-candidates > li').count() === 3 && await root.locator('.smart-checklist-title').count() === 0, 'TC03 candidate-only filter');
  check(await root.locator('.smart-candidates input, .smart-candidates select').count() === 0, 'TC20 no candidate completion/priority controls');
  const friend = root.locator(`#record-${id(8)} .smart-candidate-title`);
  const reels = root.locator(`#record-${id(9)} .smart-candidate-title`);
  bodyMode = 'slow'; await friend.click();
  await root.getByText('세부 내용을 불러오는 중입니다.').waitFor();
  check(await friend.getAttribute('aria-expanded') === 'true', 'TC14 loading keeps card expanded');
  await root.getByText('밀크티·요거트 10 + 차·과일주스 7').waitFor();
  check(await root.locator(`#candidate-${id(8)} .travel-body-to_do`).count() === 17 || await root.locator(`#candidate-${id(8)}`).innerText().then(t => t.includes('QA 추천 17')), 'TC04 17 nested recommendations');
  bodyMode = 'ok'; await reels.click(); await root.getByText('식사 1 · 간식 1 · 디저트 1').waitFor();
  check(await friend.getAttribute('aria-expanded') === 'true', 'TC18 cards keep independent open state');
  check(await root.locator(`#candidate-${id(9)}`).innerText().then(t => t.includes('QA 추천 3') && t.includes('상호 미확인')), 'TC05 3 recommendations and unidentified menu');
  check(await root.locator('.smart-checklist-procedure').count() === 0, 'TC11 candidate to-dos are not preparation procedures');
  check(writes === 0, 'TC20 expanding candidates sends no writes');
  for (const width of [320, 390, 430, 1440]) {
    await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `TC17 no document overflow ${width}`);
    check(await root.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `TC17 no checklist overflow ${width}`);
    check(await friend.evaluate(el => el.getBoundingClientRect().height >= 44 && getComputedStyle(el.querySelector('strong')).fontSize === '16px'), `TC17 touch target and type ${width}`);
    await page.locator('.travel-content').evaluate(el => { el.scrollTop = 0; });
    await page.screenshot({ path: `${output}/${width}.png`, fullPage: true });
    if (width === 390 || width === 1440) {
      await friend.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${output}/recommendations-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await friend.focus(); await page.keyboard.press('Enter');
  check(await friend.getAttribute('aria-expanded') === 'false', 'TC17 keyboard toggle');
  const search = root.getByRole('searchbox');
  await search.fill(' no match ');
  check(await root.getByText('조건에 맞는 항목이 없습니다.').isVisible(), 'TC06 empty result');
  check(await root.getByRole('status').innerText().then(t => t.includes('no match')), 'TC07 active search visible');
  await root.getByRole('button', { name: '필터 초기화', exact: true }).first().click();
  check(await search.inputValue() === '' && await root.locator('.smart-candidates > li').count() === 3, 'TC06 reset clears search and management');
  check(await root.locator('.smart-preparation').innerText().then(t => t.includes('33%')), 'TC13 filter-independent preparation');
  await page.reload(); await root.waitFor();
  check(await reels.getAttribute('aria-expanded') === 'true', 'TC18 expanded record survives reload');
  await reels.click(); bodyMode = 'fail'; await reels.click(); await root.getByRole('alert').waitFor();
  check(await root.getByRole('link', { name: '추천 원본에서 확인' }).isVisible(), 'TC14 failure offers source fallback');
  bodyMode = 'partial'; await root.getByRole('button', { name: '다시 시도' }).click();
  await root.getByText('일부 내용은', { exact: false }).waitFor();
  check(await root.getByRole('link', { name: 'Notion 원본', exact: true }).isVisible(), 'TC14 partial body offers source fallback');
  await reels.click(); bodyMode = 'empty'; await reels.click();
  await root.getByText('등록된 세부 내용이 없습니다.').waitFor();
  check(true, 'TC14 empty body distinguished');
  await page.goto(`http://127.0.0.1:5186/#trip=${otherId}&tab=checklist`);
  await root.getByText('다른 여행 후보', { exact: true }).waitFor();
  check(await root.getByText('집계 대상 없음').isVisible() && await root.locator('progress').count() === 0, 'TC12 zero denominator is not 0 or 100 percent');
  check(await root.locator('.smart-candidate-title[aria-expanded=true]').count() === 0, 'TC18 other trip open state isolated');
  check(await root.locator('.smart-candidates > li').count() === 1, 'TC10 ongoing trip candidates visible');
  check(writes === 0 && detailReads > 0 && errors.length === 0, 'TC20 no writes or render errors throughout');
  return { passed: checks.length, checks, writes, bodyReads, errors, managementCount: await management.count() };
}
