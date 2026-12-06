import { buildScheduleTimeline, groupClock, scheduleClock } from './scheduleTimelineModel.js';
import { tripCalendar } from './todaySchedule.js';
import { formatDateTime, formatRecordDateTime, formatScheduleDateTime } from './dateDisplay.js';
import { scheduleTimeZone } from './scheduleTimeZone.js';

const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const line = (name, value) => value === null || value === undefined || value === '' ? '' : `<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`;
const timestamp = value => Number.isFinite(value) ? new Date(value).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '확인 불가';
export const canExportTravel = (data, now) => Number.isFinite(now) && Number.isFinite(data?.expiresAt) && data.expiresAt * 1000 > now;
export const travelSummaryFilename = title => `${Array.from(String(title), c => c.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(c) ? '_' : c).join('').slice(0, 80) || '여행'}-오프라인-요약.html`;

// Export only explicitly selected display fields. Never serialize the API object,
// sessions, IDs, credentials, photo URLs or hidden booking properties.
export function renderOfflineTravel(data, { savedAt = Date.now(), lastRead } = {}) {
  const { zone } = tripCalendar(data.trip, savedAt);
  const { days } = buildScheduleTimeline(data.sections.schedule ?? [], { zone });
  const bookings = data.sections.bookings ?? [];
  const info = row => {
    const v = row.visitInfo ?? {};
    const timezone = scheduleTimeZone(row, zone);
    const related = bookings.filter(b => row.bookingIds?.includes(b.id)).map(b => b.title).join(' · ');
    return `<dl>${line('일시', formatScheduleDateTime(row, zone))}${line('활동', row.activity)}${line('장소·주소', row.fields.장소)}${line('상태', row.fields.진행상태)}${line('시간대', timezone.label)}${line('시간대 기준', timezone.source)}${line('시간대 안내', timezone.notice)}${line('영업시간', v.hours)}${line('휴무일', v.closed)}${line('예상 비용', v.cost)}${line('이동수단', v.transport)}${line('소요시간', v.duration)}${line('정보 확인일', formatDateTime(v.checkedAt?.start, { timeZone: v.checkedAt?.timeZone ?? timezone.zone }))}${line('메모', row.note)}${line('관련 예약', related)}</dl>`;
  };
  const record = entry => `<article class="connection"><h4>${escape(scheduleClock(entry.source))} · ${escape(entry.source.row.title)}</h4>${info(entry.source.row)}</article>`;
  const alternative = ({ row }) => {
    const targets = (data.sections.schedule ?? []).filter(target => row.alternativeForIds?.includes(target.id)).map(target => target.title).join(' · ');
    return `<article><h4>${escape(row.title)} · ${row.planKind === 'alternative' ? '대체안' : '후보'}</h4><dl>${line('대체 조건', row.alternativeCondition)}${line('대체 대상', targets)}</dl>${info(row)}</article>`;
  };
  const itinerary = days.map(day => `<section><h2>${escape(day.date ?? '날짜 미정')}</h2>
    ${day.planned ? '<p>시작 시각순 · 시간 미정 일정은 동선 순서 참고</p>' : ''}
    ${day.entries.map(entry => entry.type === 'visit' ? `<article><h3>${escape(entry.group.number ?? '•')}. ${escape(entry.group.row.title)} <small>${escape(groupClock(entry.group))}</small></h3>${entry.group.activities.map(row => info(row)).join('')}</article>` : record(entry)).join('')}
    ${day.unplaced.length ? `<h3>추가 기록 · 위치 미확정</h3>${day.unplaced.map(record).join('')}` : ''}
    ${day.candidates.length ? `<h3>후보·대체안 · 확정 동선 제외</h3>${day.candidates.map(alternative).join('')}` : ''}
  </section>`).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(data.trip.title)} · 오프라인 요약</title>
    <style>body{font-family:system-ui,sans-serif;line-height:1.6;color:#252c32;background:#f7f5f1;margin:0;padding:20px;overflow-wrap:anywhere}main{max-width:860px;margin:auto}h1{font-size:26px}h2{font-size:21px;margin-top:28px}h3,h4{margin:0 0 8px}small{font-weight:400}article,.notice{background:white;border:1px solid #dce2dc;border-radius:12px;padding:16px;margin:12px 0}.notice{border-inline-start:4px solid #2e6754}dl{margin:0}dl>div{display:grid;grid-template-columns:100px 1fr;gap:12px;margin:8px 0}dt{color:#55665e}dd{margin:0;white-space:pre-wrap}.connection{border-inline-start:3px solid #2e6754}@media(max-width:480px){body{padding:12px}dl>div{display:block}dt{font-size:13px}article{padding:12px}}@media print{body{background:white;padding:0}article{break-inside:avoid}h2{break-after:avoid}}</style></head><body><main>
    <h1>${escape(data.trip.title)}</h1><p>${escape(data.trip.fields.여행기간)} · ${escape(data.trip.fields.여행지)}</p>
    <aside class="notice"><strong>개인 보관용 오프라인 요약 · PIN 보호 없음</strong><p>이 파일을 가진 사람은 내용을 볼 수 있습니다. 보관·공유에 유의해 주세요. Notion 변경은 자동 반영되지 않습니다.</p><p>마지막 조회: ${escape(timestamp(lastRead))}<br>저장: ${escape(timestamp(savedAt))}<br>여행 시간대: ${escape(zone ?? '확인 필요')}</p><p>텍스트만 포함합니다. 실시간 날씨·지도·사진은 포함하지 않습니다. 인쇄는 브라우저 메뉴를 사용해 주세요.</p></aside>
    ${data.trip.fields.메모 ? `<section><h2>여행 메모</h2><dl>${line('메모', data.trip.fields.메모)}</dl></section>` : ''}
    <section><h2>예약·숙소</h2>${bookings.length ? bookings.map(row => `<article><h3>${escape(row.title)}</h3><dl>${line('유형', row.fields.예약유형)}${line('예약 상태', row.fields.예약상태)}${line('이용일', formatRecordDateTime(row.fields.이용일, row, zone, '이용일'))}${line('현지 상호', row.briefing?.location ?? row.location)}${line('현지 주소', row.briefing?.address ?? row.address)}${line('예약기한', formatRecordDateTime(row.briefing?.reservationDeadline?.start, row, zone, '예약기한'))}${line('취소기한', formatRecordDateTime(row.briefing?.cancellationDeadline?.start, row, zone, '취소기한'))}</dl></article>`).join('') : '<p>등록된 예약이 없습니다.</p>'}</section>
    <h2>일정</h2>${itinerary || '<p>등록된 일정이 없습니다.</p>'}
    </main></body></html>`;
}
