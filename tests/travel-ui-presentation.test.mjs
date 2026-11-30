import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const vite = await createServer({ configFile: false, plugins: [react()], server: { middlewareMode: true, watch: null }, appType: 'custom' });
after(() => vite.close());
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const fieldsComponent = ({ fields }) => React.createElement('dl', null, Object.entries(fields).map(([k, v]) =>
  React.createElement('div', { key: k }, React.createElement('dt', null, k), React.createElement('dd', null, String(v)))));

test('collapsed records hide optional fields and only expanded remote records request their body', async () => {
  const { default: Card } = await vite.ssrLoadModule('/src/components/RecordCard.jsx');
  let calls = 0;
  const props = { tab: 'shopping', icon: 'wallet', row: { id: 'shop', title: '쇼핑 품목', fields: {
    분류: '선물', 매장: '매장', 상태: '예정', 메모: '상세 메모 원문', 위치: '현지 주소' } },
  statusFields: ['상태'], open: false, onToggle() {}, fieldsComponent,
  renderDetails: () => { calls++; return React.createElement('p', null, 'Notion 본문'); } };
  const closed = render(Card, props);
  assert.match(closed, /aria-expanded="false"/); assert.match(closed, /hidden=""/);
  assert.doesNotMatch(closed, /상세 메모 원문|현지 주소|Notion 본문/); assert.equal(calls, 0);
  const opened = render(Card, { ...props, open: true });
  assert.match(opened, /aria-expanded="true"/); assert.match(opened, /상세 메모 원문/);
  assert.match(opened, /현지 주소/); assert.match(opened, /Notion 본문/); assert.equal(calls, 1);
  assert.equal((opened.match(/>예정</g) ?? []).length, 1);
  const expense = render(Card, { ...props, tab: 'expenses', open: true,
    row: { id: 'expense', title: '지출', fields: { 통화: 'CNY', '현지 금액': 0, 결제자: '가족', 결제수단: '카드', 정산여부: false } }, statusFields: ['정산여부'] });
  assert.match(expense, /가족/); assert.match(expense, /카드/); assert.match(expense, /미정산/);
  assert.equal(calls, 1);
});

test('filter results expose all active conditions, clear actions and selected overflow choices', async () => {
  const { default: Filters } = await vite.ssrLoadModule('/src/components/RecordFilters.jsx');
  const html = render(Filters, { query: '공항', category: '기타', costType: '개인', categories: ['항공', '숙소', '철도', '버스', '공연', '기타'], costTypes: ['공금', '개인'], filterField: '분류', total: 20, count: 0, onChange() {}, onReset() {} });
  assert.match(html, /검색 결과 0건 \/ 전체 20건/); assert.match(html, /검색 조건 초기화/);
  assert.match(html, /검색어 공항 해제/); assert.match(html, /기타 분류 해제/); assert.match(html, /개인 비용구분 해제/);
  assert.match(html, /aria-live="polite"/);
  assert.ok(html.indexOf('aria-pressed="true">기타') < html.indexOf('분류 더 보기'));
  assert.match(html, /분류 더 보기 \(1\)/);
});

test('today has a single next-visit summary while first start, bookings, lodging and source timeline remain', async () => {
  const { default: Today } = await vite.ssrLoadModule('/src/components/TodayDashboard.jsx');
  const now = Date.parse('2026-12-05T00:00Z');
  const data = { trip: { calendarZone: 'Asia/Seoul', fields: { 여행기간: '2026-12-05 ~ 2026-12-06' } }, sections: {
    schedule: [{ id: 'visit', title: '다음 장소', activity: '방문 활동', note: '유지할 일정 메모', date: { start: '2026-12-05T10:00' },
      fields: { 일시: '2026-12-05T10:00', 장소: '방문 주소', 진행상태: '예정' } }],
    bookings: [{ id: 'hotel', title: '호텔 예약', fields: { 예약유형: '숙소', 이용일: '2026-12-05' }, briefing: { address: '현지 숙소 주소' } }],
  } };
  const html = render(Today, { data, now, onOpenBooking() {}, onDateChange() {} });
  assert.equal((html.match(/<h3>다음 방문<\/h3>/g) ?? []).length, 1);
  assert.doesNotMatch(html, /travel-today-next|id="travel-next-event"/);
  for (const text of ['오늘 타임라인', '유지할 일정 메모', '호텔 예약', '현지 숙소 주소', '첫 시간 확인 일정']) assert.ok(html.includes(text));
  assert.match(html, /<details class="travel-briefing-details"><summary>/);
  const otherDay = render(Today, { data, now: now - 86400000, onOpenBooking() {}, onDateChange() {} });
  assert.match(otherDay, /선택한 날의 첫 방문/);
  assert.doesNotMatch(otherDay, /현지 오늘 날짜를 선택하면/);
});
