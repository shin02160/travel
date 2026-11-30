import { shiftDate, tripCalendar } from '../todaySchedule.js';
import ScheduleTimeline from './ScheduleTimeline.jsx';
import DayBriefing from './DayBriefing.jsx';

export default function TodayDashboard({ data, selectedDate, onDateChange, now, onOpenBooking }) {
  const { start, end, today, zone } = tripCalendar(data.trip, now);
  if (!start || !end) return <p className="travel-empty">여행 기간이 등록되면 날짜별 일정을 볼 수 있습니다.</p>;
  const inTrip = today && start <= today && today <= end;
  const day = selectedDate && start <= selectedDate && selectedDate <= end ? selectedDate : inTrip ? today : start;
  const isToday = day === today;
  return <section className="travel-today" aria-label="오늘 일정">
    <header className="travel-reader-card travel-today-heading">
      <div><p className="travel-eyebrow">현지 일정</p><h2>{day}</h2><p>여행 기준: {zone ?? '시간대 확인 필요'}</p></div>
      <div className="travel-today-actions" aria-label="일정 날짜 선택">
        <button type="button" disabled={day <= start} onClick={() => onDateChange(shiftDate(day, -1))}>전날</button>
        <button type="button" disabled={!inTrip || isToday} onClick={() => onDateChange(today)}>오늘</button>
        <button type="button" disabled={day >= end} onClick={() => onDateChange(shiftDate(day, 1))}>다음날</button>
      </div>
    </header>
    <DayBriefing data={data} day={day} now={now} onOpenBooking={onOpenBooking} />
    <section className="travel-today-timeline" aria-labelledby="travel-day-timeline">
      <h3 id="travel-day-timeline">{isToday ? '오늘 타임라인' : '선택한 날짜의 타임라인'}</h3>
      <ScheduleTimeline rows={data.sections.schedule} zone={zone} bookings={data.sections.bookings} now={now} date={day} heading={false} />
    </section>
  </section>;
}
