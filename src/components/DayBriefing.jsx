import { dayBriefing } from '../travelPlanning.js';
import { scheduleClock } from '../scheduleTimelineModel.js';
import { scheduleActivity } from '../scheduleIdentity.js';
import PlaceActions from './PlaceActions.jsx';
import { tripCalendar } from '../todaySchedule.js';
import StatusChips from './StatusChips.jsx';
import './TravelPlanning.css';

export default function DayBriefing({ data, day, now, onOpenBooking }) {
  const brief = dayBriefing(data, day, now);
  const isToday = day === tripCalendar(data.trip, now).today;
  const nextEvent = brief.next?.events.find(event => !['완료', '취소'].includes(event.row.fields.진행상태) &&
    (!isToday || (event.stamp !== null && event.stamp >= now && event.row.fields.진행상태 !== '진행중'))) ?? brief.next?.events[0];
  return <section className="travel-reader-card travel-day-briefing" aria-label="하루 실행 브리핑">
    <h3>{isToday ? '다음 방문' : '선택한 날의 첫 방문'}</h3>
    {brief.next ? <div className="travel-briefing-next">
      <div className="travel-item-heading"><p className="travel-event-time">{scheduleClock(nextEvent)}</p>
        <StatusChips statuses={{ 진행상태: nextEvent.row.fields.진행상태 }} /></div>
      <h4>{brief.next.row.title}</h4>
      {scheduleActivity(nextEvent.row) && <p>{scheduleActivity(nextEvent.row)}</p>}
      <PlaceActions address={brief.next.row.fields.장소} mapUrl={brief.next.row.mapUrl} />
    </div> : <p className="travel-briefing-empty">{isToday ? '시작 시간이 확인된 다음 방문이 없습니다.' : '등록된 첫 방문이 없습니다.'}</p>}
    {brief.transfer && <div className="travel-briefing-transfer"><span>이동</span><p>{scheduleClock(brief.transfer)} · {brief.transfer.row.title}</p>
      {scheduleActivity(brief.transfer.row) && <p>{scheduleActivity(brief.transfer.row)}</p>}</div>}
    {brief.hasUntimed && <p className="travel-planning-note">시간 미정 일정은 아래 타임라인의 방문 순서로 확인해 주세요.</p>}
    <details className="travel-briefing-details"><summary>시작 정보·예약 {brief.bookings.length}건·숙소 보기</summary>
    <dl className="travel-reader-fields">
      <div><dt>첫 시간 확인 일정</dt><dd>{brief.first ? `${scheduleClock(brief.first)} · ${brief.first.row.title}` : '시작 시간이 등록된 일정이 없습니다.'}</dd></div>
      {brief.transfer?.row.visitInfo?.transport && <div><dt>이동수단</dt><dd>{brief.transfer.row.visitInfo.transport}</dd></div>}
      {brief.transfer?.row.visitInfo?.duration && <div><dt>소요시간</dt><dd>{brief.transfer.row.visitInfo.duration}</dd></div>}
      {brief.transfer?.row.visitInfo?.cost && <div><dt>예상 비용</dt><dd>{brief.transfer.row.visitInfo.cost}</dd></div>}
      {brief.next?.row.fields.장소 && <div className="travel-field-wide"><dt>도착지 장소·주소</dt><dd>{brief.next.row.fields.장소}
        <PlaceActions address={brief.next.row.fields.장소} mapUrl={brief.next.row.mapUrl} /></dd></div>}
    </dl>
    <h4>이날의 주요 예약</h4>
    {brief.bookings.length ? <ul>{brief.bookings.map(row => <li key={row.id}>
      <button className="travel-link-button" type="button" onClick={() => onOpenBooking(row)}>{row.title}</button>
    </li>)}</ul> : <p>이날과 연결된 예약이 없습니다.</p>}
    {brief.lodgings.map(row => <div className="travel-briefing-lodging" key={row.id}>
      <h4>{row.briefing?.location || row.location || row.title}</h4>
      <p>{row.briefing?.address || row.address || '현지 주소가 등록되지 않았습니다.'}</p>
      <PlaceActions address={row.briefing?.address || row.address} />
    </div>)}
    </details>
  </section>;
}
