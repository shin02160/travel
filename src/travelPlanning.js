import { dateInZone, datePart, eventStamp, scheduleTiming, tripCalendar } from './todaySchedule.js';
import { validZone } from './destinationCities.js';
import { buildScheduleTimeline } from './scheduleTimelineModel.js';

const ENDED = new Set(['완료', '취소']);
const CONFIRMED = new Set(['확정', '완료']);

export function deadlineState(value, now, zone) {
  const date = typeof value === 'string' ? { start: value } : value;
  if (!date?.start) return { label: '기한 미등록', state: 'unknown', day: null, stamp: null, days: null };
  const event = scheduleTiming({ fields: {}, date }, zone);
  const effectiveZone = date.timeZone ?? zone;
  const today = validZone(effectiveZone) ? dateInZone(new Date(now).toISOString(), effectiveZone) : null;
  const localDay = validZone(effectiveZone) ? dateInZone(date.start, effectiveZone) : event.day;
  const days = localDay && today ? Math.round((Date.parse(localDay) - Date.parse(today)) / 86400000) : null;
  if (event.issue || !event.day || (!date.start.includes('T') && date.start !== event.day) || days === null) return { label: '기한·시간대 확인 필요', state: 'unknown', day: event.day, stamp: event.stamp, days: null };
  const overdue = event.stamp === null ? days < 0 : now > event.stamp;
  return { day: localDay, stamp: event.stamp, days, state: overdue ? 'overdue' : days <= 3 ? 'soon' : 'later',
    label: overdue ? '기한 지남' : days === 0 ? '오늘 마감' : `${days}일 남음` };
}

export function bookingOnDay(booking, day) {
  const [from, to = from] = booking.fields.이용일?.split(' ~ ') ?? [];
  const start = datePart(booking.briefing?.useDate?.start ?? from);
  const end = datePart(booking.briefing?.useDate?.end ?? to) ?? start;
  return Boolean(day && start && start <= day && day <= end);
}

export function preparationItems(data, now) {
  const { zone, today } = tripCalendar(data.trip, now);
  const items = [];
  for (const row of data.sections.checklist ?? []) {
    if (ENDED.has(row.fields.상태) || row.fields.단계?.replaceAll(' ', '') === '여행후') continue;
    const deadline = row.deadline ?? row.fields.기한?.split(' ~ ')[0];
    items.push({ id: `checklist:${row.id}`, row, tab: 'checklist', kind: '준비', deadline,
      ...deadlineState(deadline, now, zone) });
  }
  for (const row of data.sections.bookings ?? []) {
    if (ENDED.has(row.fields.예약상태)) continue;
    const useEnd = row.briefing?.useDate?.end ?? row.briefing?.useDate?.start ?? row.fields.이용일?.split(' ~ ').at(-1);
    if (today && datePart(useEnd) && datePart(useEnd) < today) continue;
    if (!CONFIRMED.has(row.fields.예약상태)) {
      const deadline = row.briefing?.reservationDeadline;
      items.push({ id: `reservation:${row.id}`, row, tab: 'bookings', kind: '예약 확인', deadline,
        ...deadlineState(deadline, now, zone) });
    }
    const deadline = row.briefing?.cancellationDeadline;
    if (deadline) {
      const state = deadlineState(deadline, now, zone);
      if (state.days === null || state.days <= 7) items.push({ id: `cancellation:${row.id}`, row, tab: 'bookings',
        kind: '취소기한 확인', deadline, ...state });
    }
  }
  const ranks = { overdue: 0, soon: 1, later: 2, unknown: 3 };
  return items.toSorted((a, b) => ranks[a.state] - ranks[b.state] || (a.day ?? '9999').localeCompare(b.day ?? '9999') ||
    (a.stamp ?? Infinity) - (b.stamp ?? Infinity) || a.id.localeCompare(b.id));
}

export function dayBriefing(data, day, now) {
  const { zone, today } = tripCalendar(data.trip, now);
  const timeline = buildScheduleTimeline(data.sections.schedule ?? [], { date: day, zone });
  const route = timeline.route;
  const active = route.rows.filter(item => !item.cancelled && ['visit', 'transfer'].includes(item.kind));
  const timed = active.filter(item => item.stamp !== null).toSorted((a, b) => a.stamp - b.stamp || a.id.localeCompare(b.id));
  const visits = timeline.days.flatMap(section => section.entries.filter(entry => entry.type === 'visit').map(entry => entry.group))
    .filter(group => group.activities.some(row => !ENDED.has(row.fields.진행상태)));
  const next = day === today ? visits.find(group => group.events.some(event => event.stamp !== null && event.stamp >= now &&
    !ENDED.has(event.row.fields.진행상태) && event.row.fields.진행상태 !== '진행중')) ?? null : visits[0] ?? null;
  const transfer = day === today ? timed.find(item => item.kind === 'transfer' && !ENDED.has(item.row.fields.진행상태) &&
    (item.stamp >= now || (item.stamp <= now && item.end && eventStamp(item.end, item.zone) > now)))
    : timed.find(item => item.kind === 'transfer') ?? active.find(item => item.kind === 'transfer');
  const related = new Set(active.flatMap(item => item.row.bookingIds ?? []));
  const bookings = (data.sections.bookings ?? []).filter(row => row.fields.예약상태 !== '취소' && (bookingOnDay(row, day) || related.has(row.id)));
  return { first: timed[0] ?? null, next, transfer: transfer ?? null, bookings,
    lodgings: bookings.filter(row => row.fields.예약유형 === '숙소'),
    hasUntimed: active.some(item => item.stamp === null) };
}
