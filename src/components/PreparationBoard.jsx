import { preparationItems } from '../travelPlanning.js';
import { formatRecordDateTime } from '../dateDisplay.js';
import './TravelPlanning.css';
import { tripCalendar } from '../todaySchedule.js';

export default function PreparationBoard({ data, now, onOpen }) {
  const items = preparationItems(data, now);
  const { zone } = tripCalendar(data.trip, now);
  const render = item => <li key={item.id}>
    <button type="button" onClick={() => onOpen(item.tab, item.row)}>
      <span className="travel-preparation-title"><small>{item.kind}</small><strong>{item.row.title}</strong></span>
      <span className="travel-preparation-due"><span className="travel-planning-deadline" data-state={item.state}>{item.label}</span>
        {item.deadline && <small>{formatRecordDateTime(typeof item.deadline === 'string' ? item.deadline : item.deadline.start, { ...item.row, dateFields: { 기한: typeof item.deadline === 'string' ? null : item.deadline } }, zone, '기한')}</small>}</span>
    </button>
  </li>;
  return <section className="travel-reader-card travel-preparation" aria-label="준비와 예약 마감">
    <h2>준비·예약 마감</h2>
    <p>확인이 필요한 항목 {items.length}건 · 변경은 Notion에서 반영됩니다.</p>
    {items.length ? <><ul>{items.slice(0, 3).map(render)}</ul>
      {items.length > 3 && <details><summary>나머지 {items.length - 3}건 보기</summary><ul>{items.slice(3).map(render)}</ul></details>}
      <p className="travel-planning-note">취소기한 알림은 예약 취소를 뜻하지 않습니다. 기한이 없는 항목은 마감 시각을 추정하지 않습니다.</p>
    </> : <p>등록된 미완료 준비·예약 항목이 없습니다.</p>}
  </section>;
}
