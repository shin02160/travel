async page => {
  // Synthetic test data only. Never shipped to the application or written to Notion.
  const output = 'C:/Users/SMART-TN-093/.codex/visualizations/2026/11/09/01a1c29a-41a1-7420-9a4f-cd22c848fb0b/travel-mobile-layout';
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
    checklist: [row(15, '확인 완료한 준비', { 상태: '완료', 분류: '준비' }), row(5, '중국 본토 입국신고서 온라인 작성·제출 (12/6 주하이 입국)', { 상태: '예정', 분류: '준비', 기한: '2026-12-04' }), row(16, '취소된 준비', { 상태: '취소', 분류: '서류' })],
    shopping: [row(6, '동네 가게에서 기념품 둘러보기', { 상태: '예정', 분류: '기념품', 매장: '廣州 지점', 위치: '실제 위치 필드의 합성 QA 값', 추천품목: '기념품', 메모: '재고 미확인' }), row(17, '긴 이름과 같은 브랜드의 다른 지점 廣州上海廣州上海廣州上海廣州上海廣州上海', { 상태: '완료', 분류: '문구', 매장: '上海 지점' })],
    budgets: [row(7, '식비', { 분류: '식비', '예산 KRW': 100000, 사용금액: 0 })],
    expenses: [
      { ...row(8, '동네 카페', { 분류: '식비', 비용구분: '개인', 통화: 'KRW', '현지 금액': 5000, '원화 확정액': 1592473, 결제자: 'QA 참여자', 결제수단: '카드', 정산여부: false, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '지출' } },
      { ...row(9, '함께 탄 기차', { 분류: '교통', 비용구분: '공동', 통화: 'KRW', '현지 금액': 10000, '원화 확정액': 10000, 결제일: '2026-11-30' }), posting: { status: '결제완료', type: '지출' } },
      { ...row(10, '취소 환불', { 분류: '식비', 비용구분: '개인', 통화: 'KRW', '현지 금액': 1000, '원화 확정액': -1000, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '환불' } },
      { ...row(11, '환율 없는 외화', { 분류: '쇼핑', 비용구분: '개인', 통화: 'CNY', '현지 금액': 10, 결제일: '2026-12-01' }), posting: { status: '결제완료', type: '지출' } }],
    receipts: [row(12, '연결된 영수증', { 처리상태: '완료', '관련 지출': '동네 카페' })] });
  let locked = false, empty = false, listFailure = false, imageFailure = false, relockFailure = false, budgetMode = 'zero';
  const relocks = [];
  const errors = [], checks = [], widths = [];
  page.on('pageerror', e => errors.push(e.message));
  const check = (condition, label) => { if (!condition) throw new Error(label); checks.push(label); };
  await page.clock.install({ time: new Date('2026-12-01T03:00:00Z') });
  let failTiles = false;
  await page.route('https://tile.openstreetmap.org/**', route => failTiles ? route.fulfill({ status: 503, body: '' }) : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#edf0e8"/><path d="M0 70H256M80 0V256M0 200H256" stroke="#fff" stroke-width="12"/><text x="10" y="35" font-size="12" fill="#59665f">QA tile · not a real map</text></svg>' }));
  await page.route('**/api/weather**', route => route.fulfill({ json: { utc_offset_seconds: 32400, current: { time: '2026-12-01T12:00', temperature_2m: 9, apparent_temperature: 8, weather_code: 0, is_day: 1 }, hourly: { time: Array.from({length:12}, (_,i) => `2026-12-01T${String(12+i).padStart(2,'0')}:00`), temperature_2m: Array(12).fill(9), precipitation_probability: Array(12).fill(10), weather_code: Array(12).fill(0), is_day: Array(12).fill(1) }, daily: { time: ['2026-12-05'], temperature_2m_min: [4], temperature_2m_max: [12], weather_code: [0], precipitation_probability_max: [10] } } }));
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
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ['overview', 'checklist', 'info', 'schedule', 'budgets']) {
      await page.goto(`http://127.0.0.1:5186/#trip=${ids[0]}&tab=${tab}`);
      await page.locator('.journey-trip-title').waitFor();
      const main = page.locator('main'), dock = page.locator('.journey-group-list');
      if (tab === 'overview' || tab === 'budgets') {
        const amounts = await page.locator('.journey-budget-summary dd').evaluateAll(nodes => nodes.map(el => ({ nowrap: getComputedStyle(el).whiteSpace, fits: el.scrollWidth <= el.clientWidth + 1, text: el.textContent })));
        check(amounts.length === 3 && amounts.every(a => a.fits), `Large signed amounts fit ${tab} ${width}`);
        if (width < 768) check(amounts.every(a => a.nowrap === 'nowrap'), `Amounts do not wrap ${tab} ${width}`);
      }
      if (tab === 'overview') {
        const progress = await page.locator('.journey-overview-preparation .travel-progress').evaluate(el => ({ container: el.clientWidth, bar: el.querySelector('progress').getBoundingClientRect().width }));
        check(Math.abs(progress.container - progress.bar) <= 1, `Overview progress spans available width ${width}`);
      }
      if (tab === 'checklist') {
        const progress = await page.locator('.travel-section-heading .travel-progress').evaluate(el => ({ width: el.clientWidth, bar: el.querySelector('progress').getBoundingClientRect().width }));
        check(progress.width <= 210 && Math.abs(progress.width - progress.bar) <= 1, `Header progress fits ${width}`);
      }
      if (tab === 'info') {
        const hourly = page.locator('.destination-hourly');
        await hourly.waitFor();
        await hourly.evaluate(el => { el.scrollLeft = el.scrollWidth; });
        const scrolled = await hourly.evaluate(el => ({ scrolled: el.scrollLeft > 0, right: el.getBoundingClientRect().right }));
        if (width < 1024) check(scrolled.scrolled, `Weather scroll stays internal ${width}`);
        check(scrolled.right <= width + 1, `Weather rail contained ${width}`);
      }
      const nav = page.locator('.journey-subnav');
      await nav.evaluate(el => { el.scrollLeft = el.scrollWidth; });
      if (width < 1024) {
        const layout = await main.evaluate(el => ({ bottom: el.getBoundingClientRect().bottom, height: el.clientHeight }));
        const dockTop = await dock.evaluate(el => el.getBoundingClientRect().top);
        check(layout.bottom <= dockTop + 1 && layout.height > 0, `Main never overlaps dock ${tab} ${width}`);
        await main.evaluate(el => { el.scrollTop = el.scrollHeight; });
        const end = await main.evaluate(el => ({ reached: Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 2, lastBottom: el.lastElementChild.getBoundingClientRect().bottom }));
        check(end.reached && end.lastBottom <= dockTop + 1, `End content reachable above dock ${tab} ${width}`);
        check(await page.evaluate(() => window.scrollX === 0 && window.scrollY === 0), `Document does not scroll behind dock ${tab} ${width}`);
      }
      const fits = await page.evaluate(() => ({ document: document.documentElement.scrollWidth <= innerWidth + 1, main: document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth + 1 }));
      check(fits.document && fits.main, `No horizontal page overflow ${tab} ${width}`);
      if (width === 390 && ['overview','info','checklist'].includes(tab)) {
        if (tab === 'overview') await page.locator('.journey-budget-summary').scrollIntoViewIfNeeded();
        else await main.evaluate(el => { el.scrollTop = 0; });
        await page.screenshot({path:`${output}/${tab}-mobile.png`});
      }
    }
  }
  check(errors.length === 0, `No render errors: ${errors.join('|')}`);
  return { total: checks.length, checks, errors, screenshotDirectory: output };
}
