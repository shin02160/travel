import { useId, useMemo, useRef } from 'react';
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
  const photosRef = useRef(null), visitsRef = useRef(null), memoRef = useRef(null);
  const photosId = useId(), visitsId = useId(), memoId = useId();
  const jump = ref => { ref.current?.focus({ preventScroll: true }); ref.current?.scrollIntoView({ block: 'start', behavior: 'auto' }); };
  return <div className="journey-memories">
    <header className="journey-memory-heading"><p lang="en">Little Journey Diary</p><h2>이 여행에 남겨 둔 것들</h2><p>연결된 사진과 직접 남긴 기록을 다시 펼쳐 보세요.</p></header>
    <nav className="journey-memory-jumps" aria-label="기록 바로가기"><button type="button" aria-controls={photosId} onClick={() => jump(photosRef)}>사진{gallery.result?.data?.photos ? ` ${gallery.result.data.photos.length}장` : ''}</button>
      <button type="button" aria-controls={visitsId} onClick={() => jump(visitsRef)}>발자국 {completed.length}곳</button>
      {trip.fields.메모 && <button type="button" aria-controls={memoId} onClick={() => jump(memoRef)}>원문 메모</button>}</nav>
    {trip.fields.메모 && <section className="journey-diary-note journey-memory-target" id={memoId} ref={memoRef} tabIndex={-1} aria-label="여행 원문 메모"><h3>남겨 둔 메모</h3><ExpandableText text={trip.fields.메모} /></section>}
    <div className="journey-memory-body"><div role="region" aria-label="사진 모음" className="journey-memory-target" id={photosId} ref={photosRef} tabIndex={-1}><TravelGallery {...gallery} onPinRequired={onPinRequired} /></div>
    <section className="journey-footprints journey-memory-target" id={visitsId} ref={visitsRef} tabIndex={-1} aria-label="완료된 방문 기록"><h3>여행의 발자국</h3><p>일정의 진행상태가 완료인 활동만 표시합니다.</p>
      {completed.length ? <ol>{completed.map(group => <li key={group.id}><time>{group.date || '날짜 미정'} · {groupClock(group)}</time><strong>{group.row.title}</strong>
        {group.activities.filter(row => row.fields.진행상태 === '완료').map(row => <p key={row.id}>{scheduleActivity(row) || row.title}</p>)}</li>)}</ol> : <p className="travel-empty">아직 연결된 완료 방문 기록이 없습니다.</p>}
      {visits.length > completed.length && <p>{visits.length - completed.length}곳은 완료가 확인되지 않은 계획 기록입니다. 전체 일정에서 확인할 수 있습니다.</p>}
    </section></div>
  </div>;
}
