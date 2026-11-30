import ScheduleEventDetails from './ScheduleEventDetails.jsx';
import { scheduleActivity } from '../scheduleIdentity.js';
import './TravelPlanning.css';

export default function ScheduleAlternatives({ candidates, rows, bookings, zone }) {
  if (!candidates.length) return null;
  return <section className="travel-alternatives" aria-label="후보와 대체안">
    <h4>후보·대체안</h4><p className="travel-planning-note">확정 동선과 다음 일정에 포함하지 않습니다. 선택은 Notion의 계획 구분에서 변경해 주세요.</p>
    {candidates.toSorted((a, b) => (a.row.routeOrder ?? Infinity) - (b.row.routeOrder ?? Infinity) || a.id.localeCompare(b.id)).map(({ row, date, cancelled }) => <details key={row.id} className="travel-reader-card">
      <summary><strong>{row.title}</strong> · {cancelled ? '취소' : row.planKind === 'alternative' ? '대체안' : '후보'}</summary>
      <p>{date ?? '날짜 미정'}{scheduleActivity(row) ? ` · ${scheduleActivity(row)}` : ''}</p>
      {row.alternativeCondition && <p>대체 조건: {row.alternativeCondition}</p>}
      {row.alternativeForIds?.length > 0 && <p>대체 대상: {rows.filter(item => row.alternativeForIds.includes(item.id)).map(item => item.title).join(' · ')}</p>}
      <ScheduleEventDetails row={row} bookings={bookings} tripZone={zone} inline />
    </details>)}
  </section>;
}
