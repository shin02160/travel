import { calendarZone, validZone } from './destinationCities.js';
import { validRouteOrder } from './scheduleIdentity.js';
import { scheduleTimeZone } from './scheduleTimeZone.js';
const DAY = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const TIME = /T(\d{2}:\d{2})/;
const ENDED = new Set(['완료', '취소']);
const formatters = new Map();

export function datePart(value) {
  const day = typeof value === 'string' ? value.match(DATE)?.[0] : null;
  if (!day) return null;
  const stamp = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(day) ? day : null;
}

export function shiftDate(day, offset) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + offset * DAY).toISOString().slice(0, 10);
}

function localParts(stamp, zone) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    formatters.set(zone, formatter);
  }
  return Object.fromEntries(formatter.formatToParts(stamp).map(({ type, value }) => [type, value]));
}

export function dateInZone(value, zone) {
  const day = datePart(value);
  if (!day || !zone) return day;
  const [start] = value.split(' ~ ');
  if (!start.includes('T') || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(start)) return day;
  const stamp = Date.parse(start);
  if (!Number.isFinite(stamp)) return day;
  const { year, month, day: localDay } = localParts(stamp, zone);
  return `${year}-${month}-${localDay}`;
}

export function localDateTime(stamp, zone) {
  const { year, month, day, hour, minute, second } = localParts(stamp, zone);
  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function tripCalendar(trip, now) {
  const [from, to] = trip.fields.여행기간?.split(' ~ ') ?? [];
  const start = datePart(from);
  const end = datePart(to ?? from);
  const zone = trip.defaultCityIssue ? null : validZone(trip.defaultCity?.zone) ? trip.defaultCity.zone
    : validZone(trip.calendarZone) ? trip.calendarZone : calendarZone(trip.cities, from, to ?? from);
  const today = zone ? localDateTime(now, zone).slice(0, 10) : null;
  return { start, end: start && end && end >= start ? end : null, zone, today };
}

export function chooseTrips(trips, now) {
  const active = [];
  let next = null;
  let unknownZone = false;
  for (const trip of trips) {
    if (ENDED.has(trip.fields.상태)) continue;
    const { start, end, today } = tripCalendar(trip, now);
    if (!start || !end) continue;
    if (!today) {
      unknownZone = true;
      continue;
    }
    if (start <= today && today <= end) active.push(trip);
    else if (start > today && (!next || start < next.start)) next = { trip, start };
  }
  return { active, next: next?.trip ?? null, unknownZone };
}

export function eventStamp(value, zone) {
  if (!value?.match(TIME)) return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const stamp = Date.parse(value);
    return Number.isFinite(stamp) ? stamp : null;
  }
  if (!zone) return null;
  const wall = value.slice(0, 19).padEnd(19, ':00');
  const naive = Date.parse(`${wall}Z`);
  if (!Number.isFinite(naive)) return null;
  try {
    // Try the offsets on both sides of a possible DST transition. An ambiguous
    // or nonexistent wall time needs an explicit offset from the source.
    const offsets = new Set([-DAY, 0, DAY].map(delta =>
      Date.parse(`${localDateTime(naive + delta, zone)}Z`) - (naive + delta)));
    const matches = [...offsets].map(offset => naive - offset)
      .filter(stamp => localDateTime(stamp, zone) === wall);
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
}

export function scheduleTiming(row, zone) {
  const [legacyStart, legacyEnd] = row.fields.일시?.split(' ~ ') ?? [];
  const { start = legacyStart, end = legacyEnd, allDay } = row.date ?? {};
  let day = datePart(start);
  const hasTime = typeof start === 'string' && start.includes('T');
  const validTime = !hasTime || /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(start);
  let time = !allDay && validTime ? start?.match(TIME)?.[1] : null;
  const resolved = scheduleTimeZone(row, zone);
  const effectiveZone = resolved.zone;
  const stamp = day && time && !resolved.invalid ? eventStamp(start, effectiveZone) : null;
  const endResolved = scheduleTimeZone(row, zone, 'end');
  const endStamp = end && end.includes('T') && !endResolved.invalid ? eventStamp(end, endResolved.zone) : null;
  // Local grouping and all displayed clocks derive from the same instant. Keep
  // the source strings intact for range validation and diagnostics.
  const localStart = stamp !== null && effectiveZone ? localDateTime(stamp, effectiveZone) : start;
  const localEnd = endStamp !== null && endResolved.zone ? localDateTime(endStamp, endResolved.zone) : end;
  if (stamp !== null && effectiveZone) {
    day = datePart(localStart);
    time = localStart.match(TIME)?.[1];
  }
  const invalidEndTime = typeof end === 'string' && end.includes('T') && !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.test(end);
  const invalidRange = end && (invalidEndTime || !datePart(end) || (datePart(start) && datePart(end) < datePart(start) && (stamp === null || endStamp === null)) ||
    (stamp !== null && end.includes('T') && endStamp !== null && endStamp < stamp));
  const issue = !day ? '날짜 미정' : !validTime ? '시간 오류' : invalidRange ? '일정 기간 오류' : time && stamp === null ? '시간대·시각 미확인' : null;
  return { row, start, end, localStart, localEnd, endZone: endResolved.zone, endZoneLabel: endResolved.label,
    endDay: datePart(localEnd), endTime: !allDay ? localEnd?.match(TIME)?.[1] : null,
    day, time, stamp: issue ? null : stamp, allDay, issue,
    zone: effectiveZone, zoneLabel: resolved.label, zoneSource: resolved.source, zoneNotice: resolved.notice };
}

// Compare real instants, never local clock strings or map visit numbers. Unknown
// starts follow timed events; route order only breaks ties or orders unknowns.
export function compareScheduleEvents(a, b) {
  const aTimed = Number.isFinite(a.stamp), bTimed = Number.isFinite(b.stamp);
  if (aTimed !== bTimed) return aTimed ? -1 : 1;
  if (aTimed && a.stamp !== b.stamp) return a.stamp - b.stamp;
  return (validRouteOrder(a.row.routeOrder) ?? Infinity) - (validRouteOrder(b.row.routeOrder) ?? Infinity) ||
    a.row.id.localeCompare(b.row.id);
}

export function orderScheduleDay(events) {
  return { events: events.toSorted(compareScheduleEvents),
    plan: events.some(event => event.stamp === null && validRouteOrder(event.row.routeOrder) !== null),
    warnings: events.some(event => event.issue) ? ['일정 시각·기간 확인 필요'] : [] };
}

export function planDay(rows, day, zone, now) {
  if (!day) return { events: [], next: null };
  const events = rows.flatMap(row => {
    const timing = scheduleTiming(row, zone);
    if (timing.day !== day) return [];
    const { stamp } = timing;
    const ended = ENDED.has(row.fields.진행상태);
    return [{ ...timing, passed: !ended && stamp !== null && stamp < now }];
  });
  const ordered = orderScheduleDay(events);
  return {
    events: ordered.events,
    plan: ordered.plan,
    warnings: ordered.warnings,
    next: events.toSorted(compareScheduleEvents).find(event => event.stamp !== null && event.stamp >= now &&
      !ENDED.has(event.row.fields.진행상태) && event.row.fields.진행상태 !== '진행중') ?? null,
  };
}
