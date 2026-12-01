import { useMemo } from 'react';
import { buildScheduleTimeline, groupClock } from '../scheduleTimelineModel.js';
import { tripCalendar } from '../todaySchedule.js';
import { scheduleActivity } from '../scheduleIdentity.js';
import ExpandableText from './ExpandableText.jsx';
import TravelGallery from './TravelGallery.jsx';
import { completedFootprints } from '../essentialsPresentation.js';

export default function JourneyMemories({ trip, rows, now, gallery, onPinRequired }) {
  const { zone } = tripCalendar(trip, now);
  const timeline = useMemo(() => buildScheduleTimeline(rows, { zone }), [rows, zone]);
  const visits = timeline.route.visitGroups;
  const completed = completedFootprints(visits);
  return <div className="journey-memories">
    <header className="journey-memory-heading"><p lang="en">Little Journey Diary</p><h2>이 여행에 남겨 둔 것들</h2><p>연결된 사진과 직접 남긴 기록을 다시 펼쳐 보세요.</p></header>
    {trip.fields.메모 && <section className="journey-diary-note" aria-label="여행 원문 메모"><h3>남겨 둔 메모</h3><ExpandableText text={trip.fields.메모} /></section>}
    <TravelGallery {...gallery} onPinRequired={onPinRequired} />
    <section className="journey-footprints" aria-label="완료된 방문 기록"><h3>여행의 발자국</h3><p>일정의 진행상태가 완료인 활동만 표시합니다.</p>
      {completed.length ? <ol>{completed.map(group => <li key={group.id}><time>{group.date || '날짜 미정'} · {groupClock(group)}</time><strong>{group.row.title}</strong>
        {group.activities.filter(row => row.fields.진행상태 === '완료').map(row => <p key={row.id}>{scheduleActivity(row) || row.title}</p>)}</li>)}</ol> : <p className="travel-empty">아직 연결된 완료 방문 기록이 없습니다.</p>}
      {visits.length > completed.length && <p>{visits.length - completed.length}곳은 완료가 확인되지 않은 계획 기록입니다. 전체 일정에서 확인할 수 있습니다.</p>}
    </section>
  </div>;
}
