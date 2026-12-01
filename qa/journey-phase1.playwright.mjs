async page => {
  // Synthetic test data only. Never shipped to the application or written to Notion.
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b/journey-phase1';
  const ids = [1, 2, 3, 4, 5].map(i => `00000000-0000-4000-8000-00000000000${i}`);
  const makeTrip = (i, title, status, dates, destination) => ({ id: ids[i], title,
    calendarZone: 'Asia/Seoul', cities: [], fields: { 상태: status, 여행기간: dates, 여행지: destination } });
  const trips = [makeTrip(0, '겨울 바다로 떠나는 여정', '준비중', '2026-12-05 ~ 2026-12-08', '목포'),
    makeTrip(1, '도시 사이, 느리게 걷기', '여행중', '2026-12-01 ~ 2026-12-03', '마카오 · 광저우'),
    makeTrip(2, '함께 남긴 작은 순간들', '완료', '2026-11-21', '부산'),
    makeTrip(3, '가족과 다시 만나는 상하이', '준비중', '2027-03-01 ~ 2027-03-05', '상하이'),
    makeTrip(4, '취소된 여정', '취소', '2026-10-01', '서울')];
  const row = (i, title, fields) => ({ id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, title, fields });
  const sections = id => ({ bookings: [row(1, '바다로 가는 기차', { 예약유형: '기차', 예약상태: '확정', 이용일: '2026-12-05T08:24' }),
    { ...row(2, '바닷가의 작은 숙소', { 예약유형: '숙소', 예약상태: '확정', 이용일: '2026-12-05 ~ 2026-12-08' }), location: '현지 숙소 이름', address: 'QA 숙소 주소' }],
    schedule: [row(3, '바다와 만나는 산책길', { 구분: '관광', 진행상태: '예정', 일시: `${id === ids[1] ? '2026-12-01' : '2026-12-05'}T14:00`, 장소: 'QA 산책길' }),
      row(4, '골목의 작은 식당', { 구분: '식사', 진행상태: '예정', 일시: `${id === ids[1] ? '2026-12-01' : '2026-12-05'}T18:00`, 장소: 'QA 식당' })]
      .map((r, i) => ({ ...r, activity: i ? '저녁 식사' : '바다를 따라 천천히 산책', date: { start: r.fields.일시, timeZone: 'Asia/Seoul' }, coordinates: { lat: 34.78 + i * .01, lng: 126.38 + i * .01 }, bookingIds: [], routeOrder: i + 1 })),
    checklist: [row(5, '출발 전 예약 내역 다시 확인하기', { 상태: '예정', 분류: '준비', 기한: '2026-12-04' })],
    shopping: [row(6, '동네 가게에서 기념품 둘러보기', { 상태: '예정', 분류: '기념품' })],
    budgets: [row(7, '식비', { 분류: '식비', '예산 KRW': 100000, 사용금액: 0 })],
    expenses: [row(8, '동네 카페', { 분류: '식비', 비용구분: '개인', 통화: 'KRW', '현지 금액': 5000, '원화 확정액': 5000, 결제수단: '카드', 정산여부: false, 결제일: '2026-12-01' })],
    receipts: [] });
  let locked = true, empty = false, listFailure = false, imageFailure = false;
  const errors = [], checks = [], widths = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (condition, label) => { if (!condition) throw new Error(label); checks.push(label); };
  await page.clock.install({ time: new Date('2026-12-01T03:00:00Z') });
  await page.route('**/api/trips**', async route => {
    const request = route.request(), address = request.url();
    const id = address.split('?')[0].split('/')[5];
    if (request.method() === 'POST') {
      const valid = request.postDataJSON()?.pin === '0427';
      if (valid) locked = false;
      return route.fulfill({ status: valid ? 200 : 401, json: valid ? { unlocked: true } : { error: 'invalid_pin' } });
    }
    if (!id) return route.fulfill({ status: listFailure ? 502 : 200, json: listFailure ? { error: 'notion_unavailable' } : { trips: empty ? [] : trips } });
    const section = address.match(/[?&]section=([^&]+)/)?.[1];
    if (section === 'cover') return imageFailure ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ path: 'public/destination-guangzhou.jpg' });
    if (locked) return route.fulfill({ status: 401, json: { error: 'trip_pin_required' } });
    const expiresAt = Math.floor(Date.parse('2026-12-02T03:00:00Z') / 1000);
    if (section === 'photos') return route.fulfill({ json: { configured: true, expiresAt,
      coverId: 'photo', photos: id === ids[2] ? [{ id: 'photo', title: '바다에서 남긴 하루', src: '/destination-busan.png', shotAt: '2026-11-21' }] : [] } });
    if (section) return route.fulfill({ json: { blocks: [], fields: {}, partial: false, expiresAt } });
    const trip = trips.find(t => t.id === id);
    return route.fulfill({ json: { trip: { ...trip, fields: { ...trip.fields, 총예산: 300000, 총지출: 0, 잔여예산: 300000, 메모: '직접 남긴 여행 메모입니다.\n사진과 함께 다시 꺼내 보는 하루.' } }, sections: sections(id), expiresAt } });
  });
  const goto = async (i, tab = 'overview', extra = '') => {
    await page.goto(`http://127.0.0.1:5185/${i === null ? '' : `#trip=${ids[i]}&tab=${tab}${extra}`}`);
    await page.locator(i === null ? '.journey-home' : locked ? '.travel-pin' : '.journey-trip-title').waitFor();
  };
  const shot = async name => {
    await page.locator('img').evaluateAll(async images => { await Promise.all(images.map(async image => {
      image.loading = 'eager';
      try { await image.decode(); } catch { /* Broken image fallback is tested separately. */ }
    })); });
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await goto(null);
  check(await page.locator('.journey-card').count() === 5, 'All five trips visible without PIN');
  await shot('home-pc');
  await page.getByRole('button', { name: trips[0].title, exact: true }).click();
  await page.locator('#travel-pin').waitFor();
  check(await page.locator('.journey-trip-title').count() === 0, 'Locked detail not rendered');
  await page.locator('#travel-pin').fill('0000');
  await page.getByRole('button', { name: '여행 열기' }).click();
  await page.getByText('여행 비밀번호가 올바르지 않습니다.').waitFor();
  await page.locator('#travel-pin').fill('0427');
  await page.getByRole('button', { name: '여행 열기' }).click();
  await page.locator('.journey-trip-title').waitFor();
  check(true, 'Invalid then valid PIN behavior');
  await shot('planned-pc');
  await page.getByRole('navigation', { name: '여행 메뉴 그룹' }).getByRole('button', { name: '준비', exact: true }).click();
  await page.getByRole('navigation', { name: '준비 상세 메뉴' }).getByRole('button', { name: '쇼핑 리스트', exact: true }).click();
  await page.getByRole('navigation', { name: '여행 메뉴 그룹' }).getByRole('button', { name: '지출', exact: true }).click();
  await page.getByRole('navigation', { name: '여행 메뉴 그룹' }).getByRole('button', { name: '준비', exact: true }).click();
  check(page.url().includes('tab=shopping'), 'Group restores last selected shopping route');
  await page.reload(); await page.locator('.journey-trip-title').waitFor();
  check(page.url().includes('tab=shopping'), 'Reload preserves direct route');
  for (const tab of ['overview', 'today', 'schedule', 'bookings', 'budgets', 'expenses', 'receipts', 'checklist', 'packing', 'shopping', 'photos', 'info']) {
    await goto(0, tab, '&date=2026-12-05');
    check(await page.locator('.journey-group-list button[aria-pressed=true]').count() === 1, `${tab}: selected group and direct URL`);
    check(page.url().includes('date=2026-12-05'), `${tab}: selected date retained`);
  }
  await goto(0, 'bookings');
  await page.getByRole('searchbox', { name: '제목 검색' }).fill('기차');
  await page.getByRole('button', { name: '바다로 가는 기차 상세 보기' }).click();
  await page.reload(); await page.locator('.journey-trip-title').waitFor();
  check(await page.getByRole('searchbox', { name: '제목 검색' }).inputValue() === '기차', 'Search persists across reload');
  check(await page.getByRole('button', { name: '바다로 가는 기차 상세 접기' }).getAttribute('aria-expanded') === 'true', 'Expanded detail persists across reload');
  await page.getByRole('button', { name: '검색 조건 초기화' }).click();
  await shot('management-pc');
  await goto(1); await shot('active-pc');
  await goto(2); await shot('completed-pc');
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    for (const [i, tab] of [[null, 'overview'], [0, 'overview'], [0, 'bookings'], [0, 'today'], [2, 'overview']]) {
      await goto(i, tab);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(overflow <= 1, `No page overflow: ${width}px ${i === null ? 'home' : `${i}/${tab}`}`);
    }
    widths.push(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [i, name] of [[null, 'home-mobile'], [0, 'planned-mobile'], [1, 'active-mobile'], [2, 'completed-mobile']]) { await goto(i); await shot(name); }
  await goto(0, 'bookings'); await shot('management-mobile');
  const targets = await page.locator('.journey-group-list button').evaluateAll(buttons => buttons.map(b => ({ width: b.getBoundingClientRect().width, height: b.getBoundingClientRect().height })));
  check(targets.every(b => b.width >= 44 && b.height >= 44), 'Mobile group targets >=44px');
  await page.keyboard.press('Tab');
  check(await page.evaluate(() => document.activeElement.tagName !== 'BODY'), 'Keyboard focus reaches controls');
  imageFailure = true; await goto(null); await shot('images-missing-mobile');
  check(await page.getByText('대표 사진 미등록').count() > 0, 'Missing photos have explicit fallback');
  empty = true; await goto(null); await page.getByText('아직 등록된 여행이 없습니다.').waitFor(); await shot('empty-mobile');
  empty = false; listFailure = true; await page.reload(); await page.getByRole('button', { name: '다시 시도' }).waitFor(); await shot('error-mobile');
  listFailure = false; await page.getByRole('button', { name: '다시 시도' }).click(); await page.locator('.journey-home').waitFor();
  check(true, 'Error, empty and retry states');
  check(errors.length === 0, `No uncaught render errors: ${errors.join('|')}`);
  return { checks, widths, errors, screenshotDirectory: output, fixtureNotice: 'Synthetic QA data, not a live Notion snapshot' };
}
