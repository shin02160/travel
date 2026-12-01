async page => {
  // Synthetic test data only. Never shipped to the application or written to Notion.
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b/travel-ux-refinements';
  const ids = [1, 2, 3, 4, 5].map(i => `00000000-0000-4000-8000-00000000000${i}`);
  const makeTrip = (i, title, status, dates, destination) => ({ id: ids[i], title,
    calendarZone: 'Asia/Seoul', cities: [{ id: 'QA_CITY', name: 'QA 도시', zone: 'Asia/Seoul', latitude: 34.78, longitude: 126.38 }], fields: { 상태: status, 여행기간: dates, 여행지: destination } });
  const trips = [makeTrip(0, '겨울 바다로 떠나는 여정', '준비중', '2026-12-05 ~ 2026-12-08', '목포'),
    makeTrip(1, '도시 사이, 느리게 걷기', '여행중', '2026-12-01 ~ 2026-12-03', '마카오 · 광저우'),
    makeTrip(2, '함께 남긴 작은 순간들', '완료', '2026-11-21', '부산'),
    makeTrip(3, '가족과 다시 만나는 상하이', '준비중', '2027-03-01 ~ 2027-03-05', '상하이'),
    makeTrip(4, '취소된 여정', '취소', '2026-10-01', '서울')];
  const row = (i, title, fields) => ({ id: `10000000-0000-4000-8000-${String(i).padStart(12, '0')}`, title, fields });
  const sections = id => ({ bookings: [row(1, '바다로 가는 기차', { 예약유형: '기차', 예약상태: '확정', 결제상태: '결제완료', 이용일: '2026-12-05T08:24' }),
    { ...row(2, '바닷가의 작은 숙소', { 예약유형: '숙소', 예약상태: '확정', 결제상태: '미결제', 이용일: '2026-12-05 ~ 2026-12-08' }), location: '현지 숙소 이름', address: 'QA 숙소 주소 · 廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州廣州' }],
    schedule: [row(3, '바다와 만나는 산책길', { 구분: '관광', 진행상태: '예정', 일시: `${id === ids[1] ? '2026-12-01' : '2026-12-05'}T14:00`, 장소: 'QA 산책길' }),
      row(4, '골목의 작은 식당', { 구분: '식사', 진행상태: '예정', 일시: `${id === ids[1] ? '2026-12-01' : '2026-12-05'}T18:00`, 장소: 'QA 식당' })]
      .map((r, i) => {
        const stamp = id === ids[2] ? r.fields.일시.replace('2026-12-05', '2026-11-21') : r.fields.일시;
        return { ...r, fields: { ...r.fields, 일시: stamp, 진행상태: id === ids[2] && i === 0 ? '완료' : '예정' }, activity: i ? '저녁 식사' : '바다를 따라 천천히 산책', date: { start: stamp, timeZone: 'Asia/Seoul' }, coordinates: { lat: 34.78 + i * .01, lng: 126.38 + i * .01 }, bookingIds: [], routeOrder: i + 1 };
      }),
    checklist: [row(15, '확인 완료한 준비', { 상태: '완료', 분류: '준비' }), row(5, '출발 전 예약 내역 다시 확인하기', { 상태: '예정', 분류: '준비', 기한: '2026-12-04' }), row(16, '취소된 준비', { 상태: '취소', 분류: '서류' })],
    shopping: [row(6, '동네 가게에서 기념품 둘러보기', { 상태: '예정', 분류: '기념품', 매장: '廣州 지점', 위치: '실제 위치 필드의 합성 QA 값', 추천품목: '기념품', 메모: '재고 미확인' }), row(17, '긴 이름과 같은 브랜드의 다른 지점 廣州上海廣州上海廣州上海廣州上海廣州上海', { 상태: '완료', 분류: '문구', 매장: '上海 지점' })],
    budgets: [row(7, '식비', { 분류: '식비', '예산 KRW': 100000, 사용금액: 0 })],
    expenses: [
      { ...row(8, '동네 카페', { 분류: '식비', 비용구분: '개인', 통화: 'KRW', '현지 금액': 5000, '원화 확정액': 5000, 결제자: 'QA 참여자', 결제수단: '카드', 정산여부: false, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '지출' } },
      { ...row(9, '함께 탄 기차', { 분류: '교통', 비용구분: '공동', 통화: 'KRW', '현지 금액': 10000, '원화 확정액': 10000, 결제일: '2026-11-30' }), posting: { status: '결제완료', type: '지출' } },
      { ...row(10, '취소 환불', { 분류: '식비', 비용구분: '개인', 통화: 'KRW', '현지 금액': 1000, '원화 확정액': -1000, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '환불' } },
      { ...row(11, '환율 없는 외화', { 분류: '쇼핑', 비용구분: '개인', 통화: 'CNY', '현지 금액': 10, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '지출' } }],
    receipts: [row(12, '연결된 영수증', { 처리상태: '완료', '관련 지출': '동네 카페' })] });
  let locked = false, empty = false, listFailure = false, imageFailure = false, relockFailure = false, budgetMode = 'missing';
  const relocks = [];
  const errors = [], checks = [], widths = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (condition, label) => { if (!condition) throw new Error(label); checks.push(label); };
  await page.clock.install({ time: new Date('2026-12-01T03:00:00Z') });
  let failTiles = false;
  await page.route('https://tile.openstreetmap.org/**', route => failTiles ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#edf0e8"/><path d="M0 70H256M80 0V256M0 200H256" stroke="#fff" stroke-width="12"/><text x="10" y="35" font-size="12" fill="#59665f">QA tile · not a real map</text></svg>' }));
  await page.route('**/api/weather**', route => route.fulfill({ json: { utc_offset_seconds: 32400, current: { time: '2026-12-01T12:00', temperature_2m: 9, apparent_temperature: 8, weather_code: 0, is_day: 1 }, daily: { time: ['2026-12-05'], temperature_2m_min: [4], temperature_2m_max: [12], weather_code: [0], precipitation_probability_max: [10] } } }));
  await page.route('**/api/trips**', async route => {
    const request = route.request(), address = request.url();
    const id = address.split('?')[0].split('/')[5];
    if (request.method() === 'DELETE') {
      relocks.push(id);
      if (relockFailure) return route.fulfill({ status: 503, json: { error: 'fixture_failure' } });
      locked = true;
      return route.fulfill({ headers: { 'Set-Cookie': `travel_trip_access=; Path=/api/trips/${id}; HttpOnly; SameSite=Strict; Max-Age=0` }, json: { locked: true } });
    }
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
      coverId: 'photo', photos: id === ids[2] ? [{ id: 'photo', title: '바다에서 남긴 하루', src: '/destination-busan.png', shotAt: '2026-11-21' }, { id: 'two', title: '직접 남긴 다른 사진', src: '/destination-guangzhou.jpg', type: '풍경', place: '사진에 등록된 장소' }] : [] } });
    if (section === 'info') return route.fulfill({ json: { configured: true, cards: [{ category: '지역 특징', text: '직접 기록한 지역 안내입니다.', clothing: '가벼운 외투를 준비합니다.', status: '확인', date: '2026-11-30' }] } });
    if (section) return route.fulfill({ json: { blocks: [], fields: {}, partial: false, expiresAt } });
    const trip = trips.find(t => t.id === id), detail = sections(id);
    if (budgetMode === 'missing') detail.budgets = [];
    if (id === ids[2]) detail.schedule.push({ ...detail.schedule[1], id: '10000000-0000-4000-8000-000000000018', title: '나중의 계획 장소', routeOrder: 3,
      fields: { ...detail.schedule[1].fields, 일시: '2026-11-21T19:00' }, date: { start: '2026-11-21T19:00', timeZone: 'Asia/Seoul' } });
    return route.fulfill({ json: { trip: { ...trip, fields: { ...trip.fields, 총예산: budgetMode === 'over' ? 5000 : budgetMode === 'normal' ? 300000 : 0, 총지출: 0, 잔여예산: 0, 메모: '직접 남긴 여행 메모입니다.\n사진과 함께 다시 꺼내 보는 하루.' } }, sections: detail, expiresAt } });
  });
  const goto = async (i, tab = 'overview', extra = '') => {
    await page.goto(`http://127.0.0.1:5186/${i === null ? '' : `#trip=${ids[i]}&tab=${tab}${extra}`}`);
    await page.locator(i === null ? '.journey-home' : locked ? '.travel-pin' : '.journey-trip-title').waitFor();
  };
  const shot = async name => {
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    if (await page.locator('.route-map-canvas').count()) await page.locator('.leaflet-tile-loaded').first().waitFor();
    await page.locator('img').evaluateAll(async images => { await Promise.all(images.map(async image => {
      image.loading = 'eager';
      try { await image.decode(); } catch { /* Broken image fallback is tested separately. */ }
    })); });
    await page.screenshot({ path: `${output}/${name}.png`, fullPage: true });
  };
  const openFilters = async () => {
    const toggle = page.getByRole('button', { name: '검색·필터', exact: true });
    if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.context().clearCookies();
  await page.context().addCookies([{ name: 'travel_trip_access', value: 'previous-authenticated-session', domain: '127.0.0.1', path: `/api/trips/${ids[0]}`, httpOnly: true }]);
  await goto(null);
  check(await page.locator('.journey-card').count() === 4 && await page.locator('.journey-feature').count() === 1, 'All five trips visible without duplicate featured card');
  await shot('home-pc');
  await page.getByRole('button', { name: trips[0].title, exact: true }).click();
  await page.locator('#travel-pin').waitFor();
  check(relocks[0] === ids[0], 'List entry clears the selected trip session before detail navigation');
  check(!(await page.context().cookies(`http://127.0.0.1:5186/api/trips/${ids[0]}`)).some(cookie => cookie.name === 'travel_trip_access'), 'Old HttpOnly access cookie removed by relock response');
  check(await page.locator('.journey-trip-title').count() === 0, 'Locked detail not rendered');
  await page.locator('#travel-pin').fill('0000');
  await page.getByRole('button', { name: '여행 열기' }).click();
  await page.getByText('여행 비밀번호가 올바르지 않습니다.').waitFor();
  await page.locator('#travel-pin').fill('0427');
  await page.getByRole('button', { name: '여행 열기' }).click();
  await page.locator('.journey-trip-title').waitFor();
  check(true, 'Invalid then valid PIN behavior');
  await page.getByRole('button', { name: 'My Travel Hub 여행 목록' }).click(); await page.locator('.journey-home').waitFor();
  await page.getByRole('button', { name: '오늘 일정 확인', exact: true }).click(); await page.locator('#travel-pin').waitFor();
  check(relocks.at(-1) === ids[1] && await page.locator('.journey-trip-title').count() === 0, 'Featured entry also requires a fresh PIN after an authenticated visit');
  await page.locator('#travel-pin').fill('0427'); await page.getByRole('button', { name: '여행 열기' }).click(); await page.locator('.journey-trip-title').waitFor();
  await page.getByRole('button', { name: 'My Travel Hub 여행 목록' }).click(); await page.locator('.journey-home').waitFor();
  relockFailure = true;
  await page.getByRole('button', { name: trips[0].title, exact: true }).click(); await page.getByRole('alert').waitFor();
  check(await page.locator('.journey-home').count() === 1 && await page.locator('.journey-trip-title').count() === 0, 'Relock failure stays on public collection without opening detail');
  relockFailure = false;
  await page.getByRole('button', { name: trips[0].title, exact: true }).click(); await page.locator('#travel-pin').waitFor();
  await page.locator('#travel-pin').fill('0427'); await page.getByRole('button', { name: '여행 열기' }).click(); await page.locator('.journey-trip-title').waitFor();
  check((await page.locator('.travel-kpis dd').allTextContents()).join('|') === '미설정|₩14,000|—', 'Overview uses same eligible net spending and missing budget meaning');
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
    for (const [i, tab] of [[null, 'overview'], [0, 'overview'], [0, 'bookings'], [0, 'today'], [0, 'checklist'], [0, 'shopping'], [0, 'budgets'], [0, 'expenses'], [0, 'receipts'], [0, 'info'], [2, 'photos']]) {
      await goto(i, tab);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(overflow <= 1, `No page overflow: ${width}px ${i === null ? 'home' : `${i}/${tab}`}`);
    }
    widths.push(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [i, name] of [[null, 'home-mobile'], [0, 'planned-mobile'], [1, 'active-mobile'], [2, 'completed-mobile']]) { await goto(i); await shot(name); }
  await goto(0, 'bookings'); await shot('management-mobile');
  await goto(0, 'schedule');
  await page.getByRole('group', { name: '일정 날짜 선택', exact: true }).getByRole('button', { name: '2026-12-05', exact: true }).click();
  await page.getByRole('button', { name: '동선 지도', exact: true }).click();
  await page.locator('.leaflet-marker-icon').first().waitFor();
  await page.locator('.leaflet-marker-icon').first().click();
  check(await page.locator('.route-visit-list > li[data-selected=true]').count() === 1, 'Map marker selects matching visit record');
  await page.locator('.route-visit-list > li > button').nth(1).click();
  check(await page.locator('.route-marker-selected').count() === 1, 'Visit record selects marker');
  await shot('route-mobile');
  await page.getByRole('button', { name: '타임라인', exact: true }).click();
  check(await page.getByRole('group', { name: '일정 날짜 선택', exact: true }).getByRole('button', { name: '2026-12-05', exact: true }).getAttribute('aria-pressed') === 'true', 'Map and timeline share date');
  await page.reload(); await page.locator('.journey-trip-title').waitFor();
  check(await page.getByRole('group', { name: '일정 날짜 선택', exact: true }).getByRole('button', { name: '2026-12-05', exact: true }).getAttribute('aria-pressed') === 'true', 'Schedule date survives reload');
  await shot('timeline-mobile');
  await goto(0, 'checklist');
  await openFilters();
  await page.getByRole('button', { name: '미완료', exact: true }).click();
  check(await page.locator('.journey-records-checklist > li').count() === 1, 'Incomplete excludes completed and canceled');
  await page.reload(); await page.locator('.journey-records-checklist > li').waitFor();
  await openFilters();
  check(await page.getByRole('button', { name: '미완료', exact: true }).getAttribute('aria-pressed') === 'true', 'Status filter survives reload');
  await page.getByRole('button', { name: '검색 조건 초기화', exact: true }).click();
  await page.getByRole('combobox', { name: '표시 순서', exact: true }).selectOption('incomplete');
  check((await page.locator('.journey-records-checklist > li').first().textContent()).includes('출발 전'), 'Incomplete sorting is optional');
  await page.getByRole('combobox', { name: '표시 순서', exact: true }).selectOption('original');
  check((await page.locator('.journey-records-checklist > li').first().textContent()).includes('확인 완료'), 'Original source order restored');
  await shot('checklist-mobile');
  await goto(0, 'shopping');
  await openFilters();
  await page.getByRole('button', { name: '컬렉션', exact: true }).click();
  await page.getByRole('searchbox', { name: '제목 검색' }).fill('廣州 지점');
  check(await page.locator('.journey-text-collection > li').count() === 1, 'Store-name search retains branch identities');
  await page.getByRole('button', { name: '검색 조건 초기화' }).click(); await shot('shopping-mobile');
  await goto(0, 'info'); await page.getByText('가벼운 외투를 준비합니다.').waitFor(); await shot('info-mobile');
  await goto(0, 'expenses');
  await page.getByRole('tab', { name: '통계', exact: true }).click();
  check(await page.getByTestId('expense-total-spend').textContent() === '₩14,000', 'Statistics total preserves refund and excludes missing FX');
  await shot('statistics-mobile');
  await page.getByLabel('결제 시작일').fill('2026-12-01');
  await page.getByLabel('결제 종료일').fill('2026-12-01');
  check(await page.getByTestId('expense-total-spend').textContent() === '₩4,000', 'Inclusive period amount matches raw eligible entries');
  await page.locator('.expense-stats-table').getByRole('button', { name: '식비', exact: true }).click();
  check(await page.locator('.journey-records-expenses > li').count() === 2, 'Statistics drilldown shows matching period and category records');
  await page.getByRole('button', { name: '통계 범위 해제', exact: true }).click();
  check(await page.locator('.journey-records-expenses > li').count() === 4, 'Drilldown reset restores full history');
  check(await page.getByText('QA 참여자', { exact: true }).count() === 1, 'Payer shown in expense summary');
  await shot('expenses-mobile');
  await goto(2, 'photos');
  check(await page.locator('.journey-footprints ol > li').count() === 1, 'Memory footsteps only contain completed visits');
  await page.locator('.travel-photo-feature').click(); await page.getByRole('dialog').waitFor();
  await page.keyboard.press('ArrowRight');
  check(await page.getByRole('dialog').getByRole('heading', { name: '직접 남긴 다른 사진' }).count() === 1, 'Gallery keyboard photo navigation');
  await page.keyboard.press('Escape');
  check(await page.locator('.travel-photo-feature').evaluate(element => document.activeElement === element), 'Gallery closing restores focus');
  await shot('memories-mobile');
  await page.getByRole('navigation', { name: '기록 바로가기' }).getByRole('button', { name: /^발자국/ }).click();
  check(page.url().includes('tab=photos') && await page.getByRole('region', { name: '완료된 방문 기록', exact: true }).evaluate(element => document.activeElement === element), 'Footprint jump preserves trip URL and moves keyboard focus');
  await goto(2, 'overview');
  await page.getByRole('button', { name: '직접 남긴 다른 사진 사진 보기', exact: true }).click();
  check(await page.getByRole('dialog').getByRole('heading', { name: '직접 남긴 다른 사진' }).count() === 1, 'Overview photo opens the exact selected photo without losing context');
  await page.keyboard.press('Escape');
  check(await page.getByRole('button', { name: '직접 남긴 다른 사진 사진 보기', exact: true }).evaluate(element => document.activeElement === element), 'Overview lightbox restores focus to originating thumbnail');
  check(await page.getByRole('button', { name: '나머지 1곳 보기' }).count() === 1, 'Overview makes omitted visits explicit');
  await goto(0, 'shopping'); await page.reload(); await page.locator('.journey-trip-title').waitFor();
  const revealed = await page.getByRole('navigation', { name: '준비 상세 메뉴', exact: true }).evaluate(nav => {
    const button = nav.querySelector('[aria-current="page"]'), a = nav.getBoundingClientRect(), b = button.getBoundingClientRect();
    return b.left >= a.left - 1 && b.right <= a.right + 1;
  });
  check(revealed, 'Selected sub-menu is automatically scrolled into view');
  await page.getByText('전체 메뉴', { exact: true }).click();
  await page.locator('.journey-menu-options').getByRole('button', { name: '정보', exact: true }).click();
  check(page.url().includes('tab=info') && await page.locator('.journey-menu-chooser[open]').count() === 0, 'All-menu chooser reaches hidden information menu and closes');
  check(await page.getByRole('navigation', { name: '준비 상세 메뉴', exact: true }).getByRole('button', { name: '정보', exact: true }).evaluate(element => document.activeElement === element), 'All-menu selection restores focus to visible selected sub-menu');
  await goto(0, 'expenses'); await page.getByRole('tab', { name: '통계', exact: true }).click();
  if (await page.getByRole('button', { name: '여행 전체', exact: true }).count()) await page.getByRole('button', { name: '여행 전체', exact: true }).click();
  check(await page.getByTestId('expense-budget').textContent() === '미설정' && await page.getByTestId('expense-remaining-budget').textContent() === '—', 'Missing budget meaning agrees across overview and statistics');
  for (const [mode, expectedBudget, expectedRemaining] of [['zero', '₩0', '-₩14,000'], ['over', '₩5,000', '-₩9,000']]) {
    budgetMode = mode; await page.reload(); await page.getByTestId('expense-budget').waitFor();
    check(await page.getByTestId('expense-budget').textContent() === expectedBudget && await page.getByTestId('expense-remaining-budget').textContent() === expectedRemaining, `${mode}: explicit budget and remaining share one policy`);
  }
  budgetMode = 'missing';
  await page.getByRole('tab', { name: '지출 내역', exact: true }).click(); await page.reload(); await page.locator('.journey-records-expenses > li').first().waitFor();
  check(await page.getByRole('button', { name: '검색·필터', exact: true }).getAttribute('aria-expanded') === 'false', 'Mobile filters collapsed by default');
  const expenseY = await page.locator('.journey-records-expenses > li').first().evaluate(element => Math.round(element.getBoundingClientRect().top + scrollY));
  check(expenseY < 800, `First mobile expense begins before 800px: ${expenseY}`);
  await shot('compact-expenses-mobile');
  await goto(null);
  const featureHeadingCount = await page.getByRole('heading', { name: trips[1].title, exact: true }).count();
  const firstCardY = await page.locator('.journey-card').first().evaluate(element => Math.round(element.getBoundingClientRect().top + scrollY));
  const firstTitleY = await page.getByRole('button', { name: trips[0].title, exact: true }).evaluate(element => Math.round(element.getBoundingClientRect().top + scrollY));
  check(featureHeadingCount === 1 && firstCardY < 844, `Featured title shown once and other trips begin in first viewport: ${firstCardY}`);
  check(firstTitleY < 844, `First other trip title visible in initial mobile viewport: ${firstTitleY}`);
  await shot('compact-home-mobile');
  for (const [tab, name] of [['bookings', 'bookings'], ['schedule', 'route'], ['checklist', 'checklist'], ['shopping', 'shopping'], ['expenses', 'expenses'], ['info', 'info'], ['receipts', 'receipts'], ['budgets', 'budgets']]) {
    await page.setViewportSize({ width: 1440, height: 900 }); await goto(0, tab);
    if (tab === 'schedule') { await page.getByRole('button', { name: '동선 지도', exact: true }).click(); await page.locator('.leaflet-marker-icon').first().waitFor(); }
    await shot(`${name}-pc`);
  }
  await goto(2, 'photos'); await shot('memories-pc');
  failTiles = true; await goto(0, 'schedule'); await page.reload(); await page.getByText('지도 타일을 불러오지 못했습니다. 일정 목록은 계속 이용할 수 있습니다.').waitFor();
  check(await page.locator('.route-visit-list > li').count() === 2, 'Tile failure preserves visit list');
  await page.getByRole('button', { name: '타임라인', exact: true }).click();
  check(await page.locator('.schedule-stop').count() === 2, 'Timeline remains usable after tile failure');
  await page.setViewportSize({ width: 390, height: 844 });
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
