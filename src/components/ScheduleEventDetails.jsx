import { safeScheduleMapUrl } from '../mapLinks.js';
import { formatScheduleDateTime } from '../dateDisplay.js';
import { useState } from 'react';
import ExpandableText from './ExpandableText.jsx';
import VisitPlanningDetails from './VisitPlanningDetails.jsx';
import { scheduleTimeZone } from '../scheduleTimeZone.js';

export default function ScheduleEventDetails({ row, bookings = [], label = '일정 정보', inline = false, tripZone }) {
  const [copyMessage, setCopyMessage] = useState('');
  const map = safeScheduleMapUrl(row.mapUrl);
  const related = bookings.filter(booking => row.bookingIds?.includes(booking.id));
  const timeZone = scheduleTimeZone(row, tripZone);
  const content = <>
    <dl className="travel-reader-fields">
      {(row.fields.일시 || row.date?.start) && <div><dt>일시</dt><dd>{formatScheduleDateTime(row, tripZone)}</dd></div>}
      {row.fields.장소 && <div className="travel-field-wide"><dt>장소·주소</dt><dd>{row.fields.장소}</dd></div>}
      <div><dt>시간대</dt><dd>{timeZone.label}{timeZone.source && ` · ${timeZone.source}`}
        {timeZone.notice && <p>{timeZone.notice}</p>}</dd></div>
      {row.fields.구분 && <div><dt>구분</dt><dd>{row.fields.구분}</dd></div>}
      <VisitPlanningDetails info={row.visitInfo} timeZone={timeZone.zone} />
      {row.note && <div className="travel-field-wide"><dt>메모</dt><dd className="schedule-note"><ExpandableText key={row.note} text={row.note} /></dd></div>}
      {related.length > 0 && <div className="travel-field-wide"><dt>관련 예약</dt><dd><ul>{related.map(booking => <li key={booking.id}>{booking.title}</li>)}</ul></dd></div>}
    </dl>
    <div className="route-row-links">
      {map && <a href={map} target="_blank" rel="noopener noreferrer">외부 지도 열기</a>}
      {row.fields.장소 && navigator.clipboard?.writeText && <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(row.fields.장소); setCopyMessage('장소를 복사했습니다.'); }
        catch { setCopyMessage('장소를 복사하지 못했습니다.'); }
      }}>장소 복사</button>}
    </div>
    {copyMessage && <p role="status">{copyMessage}</p>}
  </>;
  return inline ? <div className="schedule-event-details">{content}</div> : <details className="schedule-event-details"><summary>{label}</summary>{content}</details>;
}
