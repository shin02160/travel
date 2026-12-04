import { datePart, localDateTime, scheduleTiming } from './todaySchedule.js';
import { scheduleTimeZone } from './scheduleTimeZone.js';
import { validZone } from './destinationCities.js';

export function formatDateTime(value, { timeZone, endTimeZone = timeZone } = {}) {
  if (typeof value !== 'string') return '';
  return value.split(' ~ ').map((part, index) => {
    const day = datePart(part);
    if (!day) return part;
    const time = part.slice(day.length).match(/^[T ]([01]\d|2[0-3]):([0-5]\d)/);
    const zone = index ? endTimeZone : timeZone;
    if (time && validZone(zone) && /(?:Z|[+-]\d{2}:\d{2})$/i.test(part)) {
      const stamp = Date.parse(part);
      if (Number.isFinite(stamp)) return localDateTime(stamp, zone).slice(0, 16).replace('T', ' ');
    }
    return time ? `${day} ${time[1]}:${time[2]}` : day;
  }).join(' ~ ');
}

// Shared by overview, booking summaries/details and schedule details. Never
// rewrite the API/source fields just to fix presentation.
export function formatRecordDateTime(value, row = {}, tripZone, field = '일시') {
  const date = row.dateFields?.[field] ?? ({
    일시: row.date, 이용일: row.briefing?.useDate ?? row.date,
    기한: row.deadline, 구매예정일: row.purchaseDate,
    예약기한: row.briefing?.reservationDeadline, 취소기한: row.briefing?.cancellationDeadline,
  })[field];
  const context = { ...row, date: date ?? { start: value?.split(' ~ ')[0], end: value?.split(' ~ ')[1] } };
  const first = scheduleTimeZone(context, tripZone);
  const last = scheduleTimeZone(context, tripZone, 'end');
  const formatted = formatDateTime(value, { timeZone: first.zone, endTimeZone: last.zone });
  if (typeof value === 'string' && value.includes(' ~ ') && first.label !== last.label && /[T ]\d{2}:\d{2}/.test(value)) {
    return formatted.split(' ~ ').map((part, i) => `${part} (${i ? last.label : first.label})`).join(' ~ ');
  }
  return formatted;
}

export function formatScheduleDateTime(row, tripZone) {
  const event = scheduleTiming(row, tripZone);
  return formatRecordDateTime([event.start, event.end].filter(Boolean).join(' ~ '), row, tripZone);
}

export function formatLocalTimestamp(timestamp) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = number => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
