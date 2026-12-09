import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { analyticsPath, redactAnalyticsEvent } from '../travelAnalytics.js';
import { Icon } from '../icons.jsx';
import { datePart, tripCalendar } from '../todaySchedule.js';
import { scheduleMatches } from '../scheduleIdentity.js';
import { formatRecordDateTime, formatLocalTimestamp } from '../dateDisplay.js';
import { calculateExpenseStatistics, expenseCategory, expenseCostType } from '../expenseStatistics.js';
import { compareBookingUseDate, sortByDisplayOrder } from '../displayOrder.js';
import { readTripViewState, saveTripViewState } from '../tripViewState.js';
import { journeyGroup } from '../journeyNavigation.js';
import { journeyStage } from '../journeyPresentation.js';
import { overviewTransport } from '../overviewTransport.js';
import { useTripPhotos } from '../useTripPhotos.js';
import ExpenseStatistics from './ExpenseStatistics.jsx';
import DestinationInfoTab from './DestinationInfoTab.jsx';
import TodayDashboard from './TodayDashboard.jsx';
import StatusChips from './StatusChips.jsx';
import TravelGallery, { PhotoLightbox } from './TravelGallery.jsx';
import ItineraryWorkspace from './ItineraryWorkspace.jsx';
import TravelNavigation from './TravelNavigation.jsx';
import ExpandableText from './ExpandableText.jsx';
import PreparationBoard from './PreparationBoard.jsx';
import OfflineSummaryExport from './OfflineSummaryExport.jsx';
import RecordCard from './RecordCard.jsx';
import ReceiptImages from './ReceiptImages.jsx';
import RecordFilters from './RecordFilters.jsx';
import JourneyCollection from './JourneyCollection.jsx';
import JourneyHero from './JourneyHero.jsx';
import DayBriefing from './DayBriefing.jsx';
import { buildScheduleTimeline, groupClock } from '../scheduleTimelineModel.js';
import BookingSummary from './BookingSummary.jsx';
import ExpenseLedgerSummary, { ExpenseAmount } from './ExpenseLedgerSummary.jsx';
import EssentialsControls from './EssentialsControls.jsx';
import JourneyMemories from './JourneyMemories.jsx';
import { essentialsRows, recordSearch } from '../essentialsPresentation.js';
import { tripBudgetValue } from '../tripBudget.js';
import { lockTripEntry } from '../tripEntry.js';
import TripBudgetSummary from './TripBudgetSummary.jsx';
import PaymentBudgets from './PaymentBudgets.jsx';
import CollapsibleFilters from './CollapsibleFilters.jsx';
import SmartChecklist, { PreparationProgress } from './SmartChecklist.jsx';
import { checklistProcedureProgress } from '../checklistTiming.js';
import PackingChecklist from './PackingChecklist.jsx';
import ShoppingChecklist from './ShoppingChecklist.jsx';
import './NotionTravel.css';
import './JourneyEditorial.css';
import './JourneyManagement.css';
import './JourneyRefinements.css';
const TravelQuickLog = import.meta.env.VITE_TRAVEL_LOG_ENABLED === 'true' ? lazy(() => import('./TravelQuickLog.jsx')) : null;

const TABS = {
  overview: '개요', today: '오늘 일정', schedule: '일정', bookings: '예약', budgets: '예산',
  expenses: '지출', receipts: '영수증', checklist: '체크리스트', packing: '간편 체크리스트', shopping: '쇼핑 리스트',
  photos: '사진', info: '정보', ...(import.meta.env.VITE_TRAVEL_LOG_ENABLED === 'true' ? { quicklog: '빠른 기록', inbox: 'Travel Inbox' } : {}),
};
const TAB_ICONS = {
  overview: 'compass', today: 'calendar', schedule: 'calendar', bookings: 'plane', budgets: 'wallet',
  expenses: 'currency', receipts: 'fileText', checklist: 'check', packing: 'check', shopping: 'wallet',
  photos: 'image', info: 'compass',
};
const FILTER_FIELDS = {
  bookings: '예약유형',
  budgets: '분류',
  expenses: '분류',
  checklist: '분류',
  shopping: '분류',
};
const WON_FIELDS = new Set(['총예산', '총지출', '잔여예산', '예산 KRW', '사용금액', '잔액', '원화 확정액', '집계 금액']);
const DATE_FIELDS = new Set(['여행기간', '일시', '이용일', '결제일', '구매예정일', '기한', '취소기한']);
const STATUS_FIELDS = {
  bookings: ['예약상태', '결제상태'],
  expenses: ['정산여부'],
  receipts: ['처리상태'],
  checklist: ['상태'],
  shopping: ['상태'],
};
const ERRORS = {
  trip_access_blocked: '이 여행은 현재 접근이 차단되어 있습니다.',
  trip_pin_not_configured: '이 여행의 비밀번호가 아직 설정되지 않았습니다.',
  invalid_pin: '여행 비밀번호가 올바르지 않습니다.',
  invalid_pin_format: '숫자 4자리를 입력해 주세요.',
  too_many_pin_attempts: '비밀번호 입력 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.',
  pin_limiter_unavailable: '비밀번호 확인 서비스에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
  notion_not_configured: 'Notion 연동을 사용하려면 서버 설정이 필요합니다.',
  trip_not_found: '이 여행은 Notion에서 조회할 수 없습니다.',
  item_not_found: '이 항목은 현재 여행에서 조회할 수 없습니다.',
  packing_not_found: '이 여행에 공통 준비물 간편 체크 페이지가 아직 없습니다.',
  trip_pin_required: '여행 비밀번호를 다시 입력해 주세요.',
  notion_unavailable: 'Notion에서 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.',
};

function tripPath(tripId) {
  return tripId ? `/api/trips/${encodeURIComponent(tripId)}` : '/api/trips';
}

async function responseData(response) {
  if (!response.headers.get('content-type')?.startsWith('application/json')) {
    throw new Error('여행 조회 API에 연결할 수 없습니다.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(ERRORS[data.error] ?? '여행을 불러오지 못했습니다.');
  return data;
}

async function readTrips(tripId, signal) {
  const response = await fetch(tripPath(tripId), { signal, credentials: 'same-origin', cache: 'no-store' });
  if (tripId && response.status === 401) return { needsPin: true };
  const data = await responseData(response);
  if (tripId && (!Number.isInteger(data.expiresAt) || data.expiresAt * 1000 <= Date.now())) {
    return { needsPin: true };
  }
  return { data };
}

function settlementLabel(value) {
  return typeof value === 'boolean' ? (value ? '정산 완료' : '미정산') : value;
}

function Fields({ fields, row, tripZone }) {
  return (
    <dl className="travel-reader-fields">
      {Object.entries(fields).map(([name, value]) => (
        <div key={name} className={/메모|주소|장소/.test(name) ? 'travel-field-wide' : undefined}>
          <dt>{name}</dt>
          <dd className={typeof value === 'number' || DATE_FIELDS.has(name) ? 'travel-number' : undefined}>{typeof value === 'number'
            ? `${WON_FIELDS.has(name) ? '₩' : ''}${value.toLocaleString('ko-KR')}${name === '현지 금액' && fields.통화 ? ` ${fields.통화}` : ''}`
            : name.includes('메모') && typeof value === 'string' && value
              ? <ExpandableText key={value} text={value} />
              : (DATE_FIELDS.has(name) ? formatRecordDateTime(value, row, tripZone, name) : settlementLabel(value)) || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

function Mark({ name, size = 18 }) {
  return <span className="travel-icon" aria-hidden="true"><Icon name={name} size={size} /></span>;
}

function ChecklistProgress({ items }) {
  return <PreparationProgress rows={items} />;
}

function OverviewBookings({ bookings, lodging = false, tripZone }) {
  const hasFlights = bookings.some(booking => booking.fields.예약유형 === '항공');
  const hasTrains = bookings.some(booking => booking.fields.예약유형 !== '항공');
  const title = lodging ? '숙소' : hasFlights && !hasTrains ? '항공편'
    : hasTrains && !hasFlights ? '기차편' : '항공편 · 기차편';
  return (
    <article className="travel-reader-card">
      <h3 className="travel-overview-booking-heading"><Mark name={lodging ? 'hotel' : hasTrains && !hasFlights ? 'train' : 'plane'} />{title}</h3>
      {bookings.length === 0 ? <p>등록된 {title} 정보가 없습니다.</p> : (
        <ul className="travel-overview-booking-list">
          {bookings.map(booking => (
            <li key={booking.id}>
              <div className="travel-item-heading">
                <h4>{booking.title}</h4>
                <StatusChips statuses={{ 예약상태: booking.fields.예약상태, 진행상태: booking.fields.진행상태 }} />
              </div>
              <Fields fields={{ 이용일: booking.fields.이용일 }} row={booking} tripZone={tripZone} />
              {lodging ? (
                <dl className="travel-lodging-address">
                  <dt>현지 상호명</dt>
                  <dd>{booking.location?.trim() || '등록되지 않았습니다.'}</dd>
                  <dt>현지 주소</dt>
                  <dd>{booking.address || '등록되지 않았습니다.'}</dd>
                </dl>
              ) : booking.location && <p className="travel-flight-route">{booking.location}</p>}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function Overview({ data, onSelectTab, now, onOpenRecord, lastRead, gallery, onPinRequired }) {
  const { trip, sections } = data;
  const { 메모 } = trip.fields;
  const bookings = sections.bookings.toSorted(compareBookingUseDate);
  const transport = overviewTransport(sections);
  const lodgings = bookings.filter(booking => booking.fields.예약유형 === '숙소');
  const [photoIndex, setPhotoIndex] = useState(null);
  const photoOpener = useRef(null);
  const stage = journeyStage(trip);
  const calendar = tripCalendar(trip, now);
  const timeline = buildScheduleTimeline(sections.schedule, { zone: calendar.zone, now });
  const photos = gallery.result?.data?.photos ?? [];
  const todayInTrip = calendar.today && calendar.start && calendar.end && calendar.today >= calendar.start && calendar.today <= calendar.end;
  const budgetSummary = <section className="travel-overview-section" aria-label="예산 요약"><div className="journey-section-heading"><h2>{stage === 'completed' ? '여행 결산' : '예산'}</h2>
    {stage === 'completed' && <button className="travel-link-button" onClick={() => onSelectTab('expenses')}>지출·정산 확인 <Mark name="arrowRight" /></button>}</div>
    <TripBudgetSummary data={data} />
  </section>;
  return (
    <section className="travel-overview" aria-label="개요">
      {stage === 'active' && <section className="journey-overview-lead" aria-label="지금의 일정">
        <div className="journey-section-heading"><h2>오늘의 여정</h2><button className="travel-link-button" onClick={() => onSelectTab('today')}>오늘 일정 보기 <Mark name="arrowRight" /></button></div>
        {todayInTrip ? <DayBriefing data={data} day={calendar.today} now={now} onOpenBooking={row => onOpenRecord('bookings', row)} />
          : <p>{calendar.today ? '오늘은 등록된 여행 기간에 포함되지 않습니다.' : '여행의 현지 시간대가 확인되면 오늘의 일정을 표시합니다.'}</p>}
      </section>}
      {stage === 'completed' && <section className="journey-memory-preview" aria-label="여행 사진 미리보기">
        <div className="journey-section-heading"><h2>이 여정에 남겨 둔 사진</h2><button className="travel-link-button" onClick={() => onSelectTab('photos')}>사진 모아보기 <Mark name="arrowRight" /></button></div>
        {!gallery.result ? <p role="status">사진을 불러오는 중입니다.</p> : gallery.result.needsPin ? <button type="button" onClick={onPinRequired}>PIN 다시 확인</button> : gallery.result.error ? <p>사진을 불러오지 못했습니다. 사진 메뉴에서 다시 시도해 주세요.</p> : photos.length ?
          <div className="journey-memory-grid">{photos.slice(0, 3).map((photo, index) => <button type="button" key={photo.id} onClick={event => { photoOpener.current = event.currentTarget; setPhotoIndex(index); }} aria-label={`${photo.title || '여행 사진'} 사진 보기`}><img src={photo.src} alt={photo.title || '등록된 여행 사진'} loading="lazy" /><span>{photo.title || '여행 사진'}</span></button>)}</div>
          : <p>아직 연결된 사진이 없습니다. 사진 메뉴에서 등록 상태를 확인할 수 있습니다.</p>}
        {메모 && <div className="journey-memory-note"><h3>남겨 둔 메모</h3><ExpandableText text={메모} /></div>}
      </section>}
      {photoIndex !== null && photos[photoIndex] && <PhotoLightbox photos={photos} index={photoIndex} setIndex={setPhotoIndex} onClose={() => setPhotoIndex(null)} opener={photoOpener} />}
      {stage === 'completed' && budgetSummary}
      {['planned', 'active'].includes(stage) && <PreparationBoard data={data} now={now} onOpen={onOpenRecord} />}
      <section className="travel-overview-section" aria-label="여정 한눈에 보기">
        <div className="journey-section-heading"><h2>{stage === 'completed' ? '등록된 여정 다시 보기' : '여정 한눈에 보기'}</h2><button className="travel-link-button" onClick={() => onSelectTab('schedule')}>전체 일정 <Mark name="arrowRight" /></button></div>
        {timeline.days.length ? <ol className="journey-day-preview">{timeline.days.slice(0, 4).map(day => <li key={day.key}>
          <span className="journey-dates">{day.date || '날짜 미정'}</span>
          <ul>{day.entries.filter(entry => entry.type === 'visit').slice(0, 2).map(entry => <li key={entry.id}><span>{groupClock(entry.group)}</span><strong>{entry.group.row.title}</strong></li>)}</ul>
          {day.entries.filter(entry => entry.type === 'visit').length > 2 && <button type="button" className="travel-link-button" onClick={() => onSelectTab('schedule')}>나머지 {day.entries.filter(entry => entry.type === 'visit').length - 2}곳 보기</button>}
          {!day.entries.some(entry => entry.type === 'visit') && <p>이동·시간 미정 일정은 전체 일정에서 확인해 주세요.</p>}
        </li>)}</ol> : <p>등록된 일정이 없습니다.</p>}
      </section>
      <section className="travel-overview-section" aria-label="이동과 숙소"><div className="journey-section-heading"><h2>이동·숙소</h2><button className="travel-link-button" onClick={() => onSelectTab('bookings')}>예약 {bookings.length}건 보기 <Mark name="arrowRight" /></button></div>
      <div className="travel-card-grid travel-overview-bookings">
        {transport.length > 0 && <OverviewBookings bookings={transport} tripZone={calendar.zone} />}
        {lodgings.length > 0 && <OverviewBookings lodging bookings={lodgings} tripZone={calendar.zone} />}
      </div>
      {(!transport.length || !lodgings.length) && <p className="journey-overview-empty-note">{!transport.length && '등록된 항공·기차 정보가 없습니다.'}{!transport.length && !lodgings.length && ' '}{!lodgings.length && '등록된 숙소 정보가 없습니다.'}</p>}
      </section>
      {stage !== 'completed' && budgetSummary}
      <section className="travel-overview-section journey-overview-preparation" aria-label="준비 요약"><div className="journey-section-heading"><h2>체크리스트</h2><button className="travel-link-button" onClick={() => onSelectTab('checklist')}>체크리스트 보기 <Mark name="arrowRight" /></button></div>
        <ChecklistProgress items={sections.checklist} />
      </section>
      {메모 && stage !== 'completed' && <section className="travel-overview-section" aria-label="여행 메모"><h2>여행 메모</h2><ExpandableText text={메모} /></section>}
      <section className="travel-overview-section travel-overview-tools" aria-label="여행 도구"><h2>여행 도구</h2>
        <OfflineSummaryExport key={lastRead} data={data} lastRead={lastRead} />
      </section>
    </section>
  );
}

function ItemBlocks({ blocks }) {
  return (
    <div className="travel-item-blocks">
      {blocks.map(({ id, type, text, checked, children }) => (
        <div className={`travel-item-block travel-item-block--${type}`} key={id}>
          {type === 'divider' ? <hr /> : type.startsWith('heading_') ? <h4>{text}</h4> : (
            <p>
              {type === 'to_do' && <span className="travel-item-check" role="img"
                aria-label={checked ? '완료' : '미완료'}>{checked ? '☑' : '☐'}</span>}
              {text}
            </p>
          )}
          {children.length > 0 && <ItemBlocks blocks={children} />}
        </div>
      ))}
    </div>
  );
}

function RecordDetails({ tripId, itemId, section, row, tripZone, candidate = false }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ section });
    if (itemId) params.set('itemId', itemId);
    fetch(`${tripPath(tripId)}?${params}`, {
      signal: controller.signal, credentials: 'same-origin', cache: 'no-store',
    }).then(responseData).then(data => {
      if (!controller.signal.aborted) setResult({ data });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ error: error.message });
    });
    return () => controller.abort();
  }, [tripId, itemId, section, attempt]);

  if (!result) return <p role="status">세부 내용을 불러오는 중입니다.</p>;
  if (result.error) return (
    <>
      <p className="travel-error-text" role="alert">{result.error}</p>
      {candidate && <a href={`https://www.notion.so/${itemId.replaceAll('-', '')}`} target="_blank" rel="noopener noreferrer">추천 원본에서 확인</a>}
      <button type="button" onClick={() => {
        setResult(null);
        setAttempt(value => value + 1);
      }}>다시 시도</button>
    </>
  );

  const { fields = {}, blocks, partial, sourceId = itemId } = result.data;
  const procedure = section === 'checklist' && !candidate ? checklistProcedureProgress(blocks) : null;
  if (section === 'bookings') {
    return (
      <>
        {Object.keys(fields).length ? <Fields fields={fields} row={{ ...row, fields, dateFields: result.data.dateFields }} tripZone={tripZone} /> : <p>등록된 세부 정보가 없습니다.</p>}
      </>
    );
  }
  return (
    <>
      {procedure?.total > 0 && <p className="smart-checklist-procedure">절차 진행률 {procedure.done}/{procedure.total} · 원본 읽기 전용{partial ? ' · 일부 내용 미조회' : ''}</p>}
      {blocks.length > 0 && <ItemBlocks blocks={blocks} />}
      {blocks.length === 0 && !partial && <p>등록된 세부 내용이 없습니다.</p>}
      {partial && <p>일부 내용은 <a href={`https://www.notion.so/${sourceId.replaceAll('-', '')}`}
        target="_blank" rel="noopener noreferrer">Notion 원본</a>에서 확인할 수 있습니다.</p>}
    </>
  );
}

function RecordList({ rows, tab, tripId, opened, onToggle, collection = false, tripZone }) {
  const statusFields = STATUS_FIELDS[tab] ?? [];
  return (
    <ul className={`travel-card-grid travel-reader-list travel-record-list journey-records-${tab}${collection ? ' journey-text-collection' : ''}`}>
      {rows.map(row => {
        const itemKey = `${row.sourceSection ?? tab}:${row.id}`;
        const icon = tab === 'bookings' ? row.fields.예약유형 === '항공' ? 'plane' : row.fields.예약유형 === '숙소' ? 'hotel' : 'train' : TAB_ICONS[tab];
        return <RecordCard key={row.id} row={row} tab={tab} icon={icon} statusFields={statusFields} fieldsComponent={Fields} tripZone={tripZone}
          summaryContent={tab === 'bookings' ? <BookingSummary row={row} tripZone={tripZone} /> : tab === 'expenses' ? <ExpenseAmount row={row} tripZone={tripZone} /> : undefined}
          renderDetails={item => <RecordDetails tripId={tripId} itemId={item.id} row={item} tripZone={tripZone} section={item.sourceSection ?? tab} />}
          open={opened.includes(itemKey)} onToggle={() => onToggle(itemKey)}>
          {tab === 'receipts' && <ReceiptImages images={row.images} title={row.title} />}
        </RecordCard>;
      })}
    </ul>
  );
}

const EXPENSE_VIEWS = { history: '지출 내역', statistics: '통계' };

function ExpenseTabs({ view, onChange }) {
  return (
    <div className="expense-stats-tabs" role="tablist" aria-label="지출 보기"
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'history' : event.key === 'End' ? 'statistics' :
          view === 'history' ? 'statistics' : 'history';
        onChange(next);
        document.getElementById(`expense-tab-${next}`).focus();
      }}>
      {Object.entries(EXPENSE_VIEWS).map(([id, label]) => (
        <button key={id} type="button" id={`expense-tab-${id}`} data-testid={`expense-subtab-${id}`}
          role="tab" aria-controls={`expense-panel-${id}`} aria-selected={view === id}
          tabIndex={view === id ? 0 : -1} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function TripDetail({ data, tab, selectedDate, onSelectTab, onDateChange, onPinRequired, now, lastRead, onSavingChange, onDataRefresh, savingChecklist }) {
  const focusRecord = useRef(null);
  const gallery = useTripPhotos(data.trip.id);
  const coverPhoto = gallery.result?.data?.photos.find(photo => photo.id === gallery.result.data.coverId);
  const [view, setView] = useState(() => {
    try {
      return readTripViewState(data.trip.id, window.sessionStorage);
    } catch {
      return readTripViewState(data.trip.id);
    }
  });
  const { expenseView, expensePeriod, expenseDrilldown, opened } = view;
  const { query = '', category = null, costType = null, status = null } = view.filters[tab] ?? {};
  useEffect(() => {
    if (!focusRecord.current) return;
    const element = document.getElementById(`record-${focusRecord.current}`);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'center' });
    focusRecord.current = null;
  }, [tab, opened]);
  useEffect(() => {
    try {
      saveTripViewState(data.trip.id, view, window.sessionStorage);
    } catch {
      // Continue with in-memory state when the browser blocks storage access.
    }
  }, [data.trip.id, view]);
  const setFilter = change => setView(previous => ({
    ...previous,
    filters: { ...previous.filters, [tab]: { ...previous.filters[tab], ...change } },
  }));
  const toggleItem = id => setView(previous => ({
    ...previous, opened: previous.opened.includes(id) ? previous.opened.filter(item => item !== id) : [...previous.opened, id],
  }));
  const isExpenses = tab === 'expenses';
  const showRoute = tab === 'schedule' && view.scheduleView === 'map';
  const showStatistics = isExpenses && expenseView === 'statistics';
  const shoppingUnconfigured = tab === 'shopping' && !Array.isArray(data.sections.shopping);
  const items = data.sections[tab] ?? [];
  const budgetValue = tripBudgetValue(data.trip, data.sections.budgets);
  const stats = isExpenses && (showStatistics || expenseDrilldown)
    ? calculateExpenseStatistics(items, budgetValue, { ...expensePeriod, zone: tripCalendar(data.trip, now).zone })
    : null;
  const ledgerStats = isExpenses && !showStatistics ? stats && expenseDrilldown ? stats : calculateExpenseStatistics(items, budgetValue) : null;
  const historyItems = isExpenses && expenseDrilldown ? items.filter(item => stats.includedIds.has(item.id)) : items;
  const filterField = FILTER_FIELDS[tab];
  const categoryOf = item => expenseCategory(item.fields[filterField]);
  const categories = filterField ? [...new Set(historyItems.map(categoryOf))] : [];
  const costTypeOf = item => expenseCostType(item.fields.비용구분);
  const costTypes = isExpenses ? [...new Set(historyItems.map(costTypeOf))] : [];
  const search = query.trim().toLowerCase();
  const filtered = historyItems.filter(item =>
    (category === null || categoryOf(item) === category) &&
    (!isExpenses || costType === null || costTypeOf(item) === costType) &&
    (tab === 'schedule' ? scheduleMatches(item, search) : recordSearch(item, search, tab)));
  let rows = filtered;
  if (tab === 'bookings') rows = sortByDisplayOrder(filtered, compareBookingUseDate);
  if (isExpenses) rows = sortByDisplayOrder(filtered);
  if (['checklist', 'shopping'].includes(tab)) rows = essentialsRows(filtered, { status, zone: tripCalendar(data.trip, now).zone });
  const selectTab = nextTab => {
    const group = journeyGroup(nextTab);
    if (group) setView(previous => ({ ...previous, navGroups: { ...previous.navGroups, [journeyGroup(tab).id]: tab, [group.id]: nextTab } }));
    if (nextTab !== tab) onSelectTab(nextTab);
  };
  const openRecord = (nextTab, row) => {
    focusRecord.current = row.id;
    setView(previous => ({ ...previous,
      filters: { ...previous.filters, [nextTab]: { query: row.title, category: null } },
      opened: [...new Set([...previous.opened, `${row.sourceSection ?? nextTab}:${row.id}`])],
      ...(nextTab === 'checklist' && { checklistSelected: row.id, checklistFilter: { ...previous.checklistFilter, query: row.title, managementCategory: '전체', state: '전체' } }),
      ...(nextTab === 'shopping' && { shoppingSelected: row.id, shoppingFilter: { ...previous.shoppingFilter, query: row.title, category: '', status: '전체' }, shoppingCollapsed: [] }),
    }));
    selectTab(nextTab);
  };
  const openExpenseHistory = (name = null, costType = null) => {
    setView(previous => ({
      ...previous,
      filters: { ...previous.filters, expenses: { query: '', category: name, costType } },
      expenseDrilldown: name !== null || costType !== null, expenseView: 'history',
    }));
    document.getElementById('expense-tab-history').focus();
  };

  return (
    <>
      <JourneyHero trip={data.trip} tab={tab} now={now} photoSrc={coverPhoto?.src}
        onSelectTab={selectTab} hasPhotos={Boolean(gallery.result?.data?.photos.length)} />
      <div className="travel-detail-layout">
        <TravelNavigation tabs={TABS} icons={TAB_ICONS} selected={tab} onSelect={selectTab} groupHistory={view.navGroups} />
        {tab === 'overview' && <Overview data={data} onSelectTab={selectTab} now={now} onOpenRecord={openRecord} lastRead={lastRead} gallery={gallery} onPinRequired={onPinRequired} />}
        {tab === 'today' && <TodayDashboard data={data} selectedDate={selectedDate} onDateChange={onDateChange} now={now}
          mode={view.todayView} onModeChange={todayView => setView(previous => ({ ...previous, todayView }))}
          onOpenBooking={row => openRecord('bookings', row)} />}
        {tab === 'packing' && <PackingChecklist tripId={data.trip.id} pending={savingChecklist} onSavingChange={onSavingChange} onPinRequired={onPinRequired} />}
        {tab === 'info' && <DestinationInfoTab key={`${data.trip.id}:${lastRead}`} trip={data.trip} now={now} />}
        {tab === 'photos' && (journeyStage(data.trip) === 'completed' ? <JourneyMemories trip={data.trip} rows={data.sections.schedule} now={now} gallery={gallery} onPinRequired={onPinRequired} /> : <TravelGallery {...gallery} onPinRequired={onPinRequired} />)}
        {tab === 'checklist' && <SmartChecklist tripId={data.trip.id} trip={data.trip} rows={items} filter={view.checklistFilter}
          bookings={data.sections.bookings} onOpenBooking={row => openRecord('bookings', row)}
          pending={savingChecklist} onPinRequired={onPinRequired}
          now={now} zone={tripCalendar(data.trip, now).zone}
          onFilter={change => setView(previous => ({ ...previous, checklistFilter: { ...previous.checklistFilter, ...change } }))}
          selectedId={view.checklistSelected} onSelect={id => setView(previous => ({ ...previous, checklistSelected: id }))}
          opened={opened} onToggle={toggleItem}
          onSavingChange={onSavingChange} onDataRefresh={onDataRefresh} renderBody={(row, candidate) => <RecordDetails key={`${row.id}:${row.version}`} tripId={data.trip.id} itemId={row.id} section="checklist" candidate={candidate} />} />}
        {tab === 'shopping' && <ShoppingChecklist trip={data.trip} rows={data.sections.shopping} filter={view.shoppingFilter}
          onFilter={change => setView(previous => ({ ...previous, shoppingFilter: { ...previous.shoppingFilter, ...change } }))}
          selectedId={view.shoppingSelected} onSelect={id => setView(previous => ({ ...previous, shoppingSelected: id }))}
          collapsed={view.shoppingCollapsed} onCollapsed={shoppingCollapsed => setView(previous => ({ ...previous, shoppingCollapsed }))}
          collection={view.shoppingView === 'collection'} onCollection={collection => setView(previous => ({ ...previous, shoppingView: collection ? 'collection' : 'list' }))}
          now={now} zone={tripCalendar(data.trip, now).zone} pending={savingChecklist} onSavingChange={onSavingChange} onPinRequired={onPinRequired} onDataRefresh={onDataRefresh}
          expenses={data.sections.expenses} onOpenExpense={row => openRecord('expenses', row)}
          renderBody={row => <RecordDetails key={`${row.id}:${row.version}`} tripId={data.trip.id} itemId={row.id} section={row.sourceSection ?? 'shopping'} />} />}
        {!['overview', 'today', 'packing', 'photos', 'info', 'checklist', 'shopping'].includes(tab) && (
          <section className="travel-section" aria-label={TABS[tab]}>
            <header className="travel-section-heading">
              <div><h2>{TABS[tab]}</h2>{!shoppingUnconfigured && !showStatistics && <p>{historyItems.length}개 항목</p>}</div>
              {tab === 'checklist' && <ChecklistProgress items={items} />}
            </header>
            {tab === 'budgets' && <><PaymentBudgets data={data} onSaved={onDataRefresh} onPinRequired={onPinRequired} onSavingChange={onSavingChange} /><details className="payment-krw-summary"><summary>전체 원화 환산 요약</summary><TripBudgetSummary data={data} /></details><h2>항목별 예산</h2></>}
            {isExpenses && <ExpenseTabs view={expenseView} onChange={value => setView(previous => ({ ...previous, expenseView: value }))} />}
            {isExpenses && (
              <div id="expense-panel-statistics" role="tabpanel" aria-labelledby="expense-tab-statistics" hidden={!showStatistics} tabIndex={0}>
                {showStatistics && <ExpenseStatistics trip={data.trip} stats={stats} period={expensePeriod}
                  onPeriodChange={value => setView(previous => ({ ...previous, expensePeriod: value }))} onCategory={openExpenseHistory}
                  onHistory={() => openExpenseHistory()} lastRead={lastRead} />}
              </div>
            )}
            <div id={isExpenses ? 'expense-panel-history' : undefined} role={isExpenses ? 'tabpanel' : undefined}
              aria-labelledby={isExpenses ? 'expense-tab-history' : undefined} hidden={showStatistics}>
              {ledgerStats && <ExpenseLedgerSummary stats={ledgerStats} scoped={expenseDrilldown} />}
              {tab === 'receipts' && <p className="journey-readonly-note">영수증 이미지를 누르면 크게 볼 수 있습니다. 처리 상태와 관련 지출은 원본 기준입니다.</p>}
              {isExpenses && expenseDrilldown && (
                <div className="expense-stats-history-scope">
                  <p>통계 집계 범위 · {expensePeriod.start || expensePeriod.end
                    ? `${expensePeriod.start || '처음'} ~ ${expensePeriod.end || '최근'}` : '여행 전체'}</p>
                  <button type="button" onClick={() => openExpenseHistory()}>통계 범위 해제</button>
                </div>
              )}
              {!shoppingUnconfigured && !showRoute && <CollapsibleFilters key={tab} count={rows.length} total={historyItems.length}
                summary={[query.trim() && `검색: ${query}`, category, isExpenses && costType, ['checklist', 'shopping'].includes(tab) && status].filter(Boolean).join(' · ')}>
              <RecordFilters query={query} category={category} costType={isExpenses ? costType : null}
                status={['checklist', 'shopping'].includes(tab) ? status : null}
                categories={categories} costTypes={costTypes} filterField={filterField} schedule={tab === 'schedule'}
                total={historyItems.length} count={rows.length} onChange={setFilter} onReset={() => setFilter({ query: '', category: null, costType: null, status: null, order: 'original' })} />
              {['checklist', 'shopping'].includes(tab) && !shoppingUnconfigured && <EssentialsControls rows={items} status={status} onChange={setFilter}
                collection={view.shoppingView === 'collection'} onCollectionChange={tab === 'shopping' ? collection => setView(previous => ({ ...previous, shoppingView: collection ? 'collection' : 'list' })) : undefined} />}
              </CollapsibleFilters>}
              {shoppingUnconfigured && <p className="travel-empty">쇼핑 리스트가 아직 연결되지 않았습니다.</p>}
              {!shoppingUnconfigured && !showRoute && tab !== 'schedule' && rows.length === 0 && <p className="travel-empty">{search || category !== null || status !== null || (isExpenses && costType !== null)
                ? '조건에 맞는 항목이 없습니다.' : '등록된 항목이 없습니다.'}</p>}
              {tab === 'schedule' && <ItineraryWorkspace trip={data.trip} rows={items} bookings={data.sections.bookings} now={now} mode={view.scheduleView}
                onModeChange={scheduleView => setView(previous => ({ ...previous, scheduleView }))} date={view.routeDate ?? 'all'} query={query}
                onDateChange={routeDate => setView(previous => ({ ...previous, routeDate }))} />}
              {!showStatistics && tab !== 'schedule' && rows.length > 0 && <RecordList rows={rows} tab={tab} tripId={data.trip.id} tripZone={tripCalendar(data.trip, now).zone}
                opened={opened} onToggle={toggleItem} collection={tab === 'shopping' && view.shoppingView === 'collection'} />}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function PinForm({ tripId, onUnlock }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showPin, setShowPin] = useState(false);

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const pin = new FormData(form).get('pin');
    setBusy(true);
    setError('');
    try {
      const response = await fetch(tripPath(tripId), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await responseData(response);
      if (data.unlocked !== true) throw new Error('여행 비밀번호를 확인할 수 없습니다.');
      form.reset();
      onUnlock();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="travel-reader-card travel-pin" aria-labelledby="travel-pin-title">
      <span className="travel-pin-icon"><Mark name="lock" size={24} /></span>
      <h1 id="travel-pin-title">여행 잠금 해제</h1>
      <p>이 여행에 설정된 숫자 4자리를 입력하세요.</p>
      <form onSubmit={submit} aria-busy={busy}>
        <label htmlFor="travel-pin">여행 비밀번호</label>
        <div className="travel-pin-entry">
          <input id="travel-pin" type={showPin ? 'text' : 'password'} name="pin" inputMode="numeric"
            pattern="[0-9]{4}" maxLength={4} autoComplete="off" required
            aria-invalid={error ? true : undefined} aria-describedby={error ? 'travel-pin-error' : undefined} />
          <button type="button" onClick={() => setShowPin(value => !value)}
            aria-label={showPin ? '비밀번호 숨기기' : '비밀번호 보기'}>
            <Mark name={showPin ? 'eyeOff' : 'eye'} size={20} />
          </button>
        </div>
        {error && <p id="travel-pin-error" className="travel-error-text" role="alert">{error}</p>}
        <button type="submit" className="travel-primary" disabled={busy}>
          {busy ? '확인 중…' : '여행 열기'} <Mark name="arrowRight" />
        </button>
      </form>
    </section>
  );
}

function readRoute() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const trip = params.get('trip');
  const tripId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(trip) ? trip : null;
  const tab = params.get('tab');
  const date = params.get('date');
  return { tripId, tab: Object.hasOwn(TABS, tab) && (tripId || ['quicklog', 'inbox'].includes(tab)) ? tab : 'overview',
    selectedDate: tripId && date === datePart(date) ? date : null };
}

export default function NotionTravel() {
  const [{ tripId, tab, selectedDate }, setRoute] = useState(readRoute);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [lastRead, setLastRead] = useState(null);
  const [enteringTrip, setEnteringTrip] = useState(null);
  const [entryError, setEntryError] = useState('');
  const [savingChecklist, setSavingChecklist] = useState(false);
  const entryPending = useRef(false);
  const content = useRef(null);
  const key = `${tripId ?? 'list'}:${revision}`;
  const current = result?.key === key ? result : null;
  const pagePath = current?.data?.trips ? '/' : current?.data?.trip ? analyticsPath(tab) : current?.needsPin ? '/access' : null;

  useLayoutEffect(() => {
    content.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [tripId, tab]);

  useEffect(() => {
    const controller = new AbortController();
    let expiryTimer;
    let pending = false;
    let locked = false;
    const load = async () => {
      if (pending || locked) return;
      pending = true;
      try {
        const value = await readTrips(tripId, controller.signal);
        if (controller.signal.aborted) return;
        clearTimeout(expiryTimer);
        locked = Boolean(value.needsPin);
        setResult({ key, ...value });
        if (value.data) setLastRead({ tripId, time: Date.now() });
        if (tripId && value.data) {
          expiryTimer = setTimeout(() => {
            locked = true;
            setResult({ key, needsPin: true });
          }, value.data.expiresAt * 1000 - Date.now());
        }
      } catch (error) {
        if (!controller.signal.aborted && !locked) setResult({ key, error: error.message });
      } finally {
        pending = false;
      }
    };
    void load();
    const refreshExpenses = () => {
      if (tripId && document.visibilityState === 'visible' && ['expenses', 'budgets'].includes(readRoute().tab)) void load();
    };
    const expenseTimer = tripId ? setInterval(refreshExpenses, 60_000) : undefined;
    return () => {
      controller.abort();
      clearTimeout(expiryTimer);
      clearInterval(expenseTimer);
    };
  }, [key, tripId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onHistory = () => setRoute(readRoute());
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);

  const navigate = (nextTrip, nextTab = 'overview', replace = false, date = null) => {
    const url = new URL(window.location.href);
    const params = new URLSearchParams();
    if (nextTrip) {
      params.set('trip', nextTrip);
      params.set('tab', nextTab);
      if (date) params.set('date', date);
    } else if (['quicklog', 'inbox'].includes(nextTab)) params.set('tab', nextTab);
    url.hash = params.toString();
    if (url.href !== window.location.href) {
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    }
    setRoute({ tripId: nextTrip, tab: nextTab, selectedDate: date });
  };

  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const enterTrip = async (id, nextTab = 'overview') => {
    if (entryPending.current) return;
    entryPending.current = true;
    setEnteringTrip(id); setEntryError('');
    try {
      await lockTripEntry(id);
      setResult(null);
      navigate(id, nextTab);
    } catch (error) {
      setEntryError(error.message);
    } finally {
      entryPending.current = false;
      setEnteringTrip(null);
    }
  };
  return (
    <div className="travel-reader journey-shell" data-surface={tripId && tab !== 'overview' ? 'smart' : 'editorial'}>
      <Analytics route={pagePath} path={pagePath} beforeSend={redactAnalyticsEvent}
        mode={import.meta.env.PROD ? 'production' : 'development'} debug={false} />
      <a className="travel-skip" href="#travel-content" onClick={event => {
        event.preventDefault();
        document.getElementById('travel-content').focus();
      }}>본문으로 이동</a>
      <header className="travel-reader-header">
        <div className="travel-bar">
          <button className="travel-brand" onClick={() => navigate(null)} aria-label="My Travel Hub 여행 목록">
            <span className="travel-brand-icon"><Mark name="compass" size={23} /></span>
            <span className="travel-brand-title" lang="en">My Travel Hub<small>PLAN · EXPLORE · REMEMBER</small></span>
          </button>
          {current?.data && (
            <button className="travel-secondary" onClick={refresh} disabled={savingChecklist}><Mark name="sync" />새로고침</button>
          )}
          {import.meta.env.VITE_TRAVEL_LOG_ENABLED === 'true' && <button className="travel-secondary" onClick={() => navigate(tripId, 'quicklog')}>빠른 기록</button>}
        </div>
      </header>
      <main id="travel-content" className="travel-content" ref={content} tabIndex={-1}>
        {['quicklog', 'inbox'].includes(tab) ? <Suspense fallback={<p role="status">기록 화면을 불러오는 중입니다.</p>}><TravelQuickLog key="owner-quick-log" initialTripId={tripId} mode={tab} onModeChange={next => navigate(tripId, next)} onExit={() => navigate(tripId)} /></Suspense> : <>
        {tripId && <button className="travel-back" onClick={() => navigate(null)}><Mark name="chevronLeft" />여행 목록</button>}
        {!current && (tab === 'expenses' ? (
          <div className="travel-empty expense-stats-loading" role="status">
            <p>지출 정보를 불러오는 중입니다.</p>
            <div aria-hidden="true"><span /><span /><span /><span /></div>
          </div>
        ) : <p className="travel-empty" role="status">여행 정보를 불러오는 중입니다.</p>)}
        {current?.error && (
          <div className="travel-empty" role="alert">
            <p>{tab === 'expenses' ? `지출 정보를 불러오지 못했습니다. ${current.error}` : current.error}</p>
            {lastRead?.tripId === tripId && <p>마지막 성공 조회 {formatLocalTimestamp(lastRead.time)}</p>}
            <button className="travel-secondary" onClick={refresh}>다시 시도</button>
          </div>
        )}
        {current?.needsPin && <PinForm key={tripId} tripId={tripId} onUnlock={refresh} />}
        {current?.data?.trips && <JourneyCollection trips={current.data.trips} now={now} navigate={enterTrip} enteringTrip={enteringTrip} entryError={entryError} />}
        {current?.data?.trip && (
          <TripDetail key={tripId} data={current.data} tab={tab} selectedDate={selectedDate} now={now} lastRead={lastRead?.time}
            onSavingChange={setSavingChecklist}
            savingChecklist={savingChecklist}
            onDataRefresh={data => {
              setResult(previous => previous?.data?.trip?.id === data.trip?.id ? { ...previous, data } : previous);
              setLastRead({ tripId: data.trip.id, time: Date.now() });
            }}
            onPinRequired={refresh}
            onSelectTab={next => navigate(tripId, next, true, selectedDate)}
            onDateChange={date => navigate(tripId, 'today', true, date)} />
        )}
        </>}
      </main>
    </div>
  );
}
