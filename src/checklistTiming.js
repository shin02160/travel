import { datePart, dateInZone, scheduleTiming } from './todaySchedule.js';
import { validZone } from './destinationCities.js';
import { checklistDone } from './checklistModel.js';

export function localChecklistDate(now, zone) {
  if (!validZone(zone)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function checklistDue(row, now, tripZone) {
  const legacy = row.fields.기한?.split(' ~ ');
  const date = row.deadline ?? (legacy?.[0] ? { start: legacy[0], end: legacy[1] ?? null } : null);
  if (!date?.start || checklistDone(row)) return null;
  const target = date.end || date.start;
  const zone = date.timeZone == null ? tripZone : date.timeZone;
  if (!validZone(zone)) return { label: '기한 시간대 확인 필요', issue: true };
  const timing = scheduleTiming({ date, fields: {} }, zone);
  const end = scheduleTiming({ date: { start: target, timeZone: date.timeZone }, fields: {} }, zone);
  if (timing.issue || end.issue) return { label: '기한 날짜·시각 확인 필요', issue: true };
  const day = dateInZone(target, zone);
  const today = localChecklistDate(now, zone);
  const days = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000;
  const overdue = target.includes('T') ? now > end.stamp : days < 0;
  return { day, days, stamp: end.stamp, overdue, issue: false,
    label: overdue ? '기한 초과' : days === 0 ? 'D-day' : `D-${days}` };
}

export function checklistProcedureProgress(blocks = []) {
  const todo = blocks.flatMap(block => [...(block.type === 'to_do' ? [block] : []), ...checklistProcedureProgress(block.children).items]);
  return { items: todo, done: todo.filter(block => block.checked === true).length, total: todo.length };
}

export function checklistPhase(trip, now, zone) {
  const today = localChecklistDate(now, zone);
  const [start, end = start] = trip.fields.여행기간?.split(' ~ ').map(datePart) ?? [];
  if (!today || !start || !end || end < start) return null;
  return today < start ? '출발전' : today > end ? '귀국후' : '여행중';
}
