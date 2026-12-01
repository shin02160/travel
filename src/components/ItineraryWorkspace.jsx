import { lazy, Suspense, useMemo } from 'react';
import { buildRouteModel } from '../routeMapModel.js';
import { tripCalendar } from '../todaySchedule.js';
import ScheduleTimeline from './ScheduleTimeline.jsx';
import ScheduleMapBoundary from './ScheduleMapBoundary.jsx';
import './ItineraryWorkspace.css';
const ScheduleRouteMap = lazy(() => import('./ScheduleRouteMap.jsx'));

export default function ItineraryWorkspace({ trip, rows, bookings, now, mode = 'timeline', onModeChange, date = 'all', onDateChange, query = '', fixedDate = false }) {
  const { zone, start, end } = tripCalendar(trip, now);
  const model = useMemo(() => buildRouteModel(rows, { zone, start, end }), [rows, zone, start, end]);
  const selectedDate = date === 'all' || model.dates.includes(date) ? date : 'all';
  return <div className="journey-itinerary-workspace">
    <div className="journey-itinerary-toolbar">
      <div className="schedule-view-switch" role="group" aria-label="일정 보기 선택">
        <button type="button" aria-pressed={mode !== 'map'} onClick={() => onModeChange('timeline')}>타임라인</button>
        <button type="button" aria-pressed={mode === 'map'} onClick={() => onModeChange('map')}>동선 지도</button>
      </div>
      <p>{zone ? `여행 기준 ${zone} · 개별 시간대는 일정 상세에서 확인` : '시간대 확인 필요 · 원본 일자를 유지합니다.'}</p>
    </div>
    {mode !== 'map' && !fixedDate && <div className="route-date-choices" role="group" aria-label="일정 날짜 선택">
      <button type="button" aria-pressed={selectedDate === 'all'} onClick={() => onDateChange('all')}>전체 · 날짜 미정 포함</button>
      {model.dates.map(day => <button type="button" key={day} aria-pressed={selectedDate === day} onClick={() => onDateChange(day)}>{day}</button>)}
    </div>}
    {mode === 'map' ? <ScheduleMapBoundary onTimeline={() => onModeChange('timeline')}>
      <Suspense fallback={<p role="status">동선 지도를 불러오는 중입니다.</p>}><ScheduleRouteMap trip={trip} rows={rows} bookings={bookings} now={now} selectedDate={selectedDate} onDateChange={onDateChange} showDateChoices={!fixedDate} /></Suspense>
    </ScheduleMapBoundary> : <ScheduleTimeline rows={rows} bookings={bookings} now={now} zone={zone} query={query} date={selectedDate} heading={!fixedDate} />}
  </div>;
}
