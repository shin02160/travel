import { buildRouteModel } from './routeMapModel.js';
import { compareScheduleEvents, datePart } from './todaySchedule.js';
import { scheduleMatches, validRouteOrder } from './scheduleIdentity.js';

export function scheduleClock(event) {
  if (!event.time) return event.allDay ? '종일' : '시간 미정';
  const endDay = event.endDay ?? datePart(event.end), endTime = event.endTime ?? event.end?.match(/T(\d{2}:\d{2})/)?.[1];
  const mixedZones = event.zoneLabel && event.endZoneLabel && event.zoneLabel !== event.endZoneLabel;
  if (!endTime || event.issue || (!mixedZones && endDay === event.day && endTime === event.time)) return event.time;
  const days = endDay && event.day ? Math.round((Date.parse(endDay) - Date.parse(event.day)) / 86400000) : 0;
  return `${event.time}${mixedZones ? ` (${event.zoneLabel})` : ''}–${days > 0 ? `${days === 1 ? '익일' : `${days}일 후`} ` : ''}${endTime}${mixedZones ? ` (${event.endZoneLabel})` : ''}`;
}

export function groupClock(group) {
  const first = group.events[0], last = group.events.at(-1);
  if (group.events.length === 1 || !first.time || !last.time) return scheduleClock(first);
  const lastClock = scheduleClock(last);
  const finish = lastClock.split('–').at(-1);
  return first.time === finish ? first.time : `${first.time}–${finish}`;
}

// Preserve every event's own local date label, even when time zones put that
// date on the other side of midnight. Confirmed instants remain globally ordered;
// an untimed event follows the last timed event on its recorded local day.
function timelineSections(rows) {
  const ordered = rows.filter(row => Number.isFinite(row.stamp)).toSorted(compareScheduleEvents);
  const unknown = rows.filter(row => !Number.isFinite(row.stamp));
  const dates = [...new Set(unknown.map(row => row.date))]
    .sort((a, b) => (a ?? '9999').localeCompare(b ?? '9999'));
  for (const date of dates) {
    const items = unknown.filter(row => row.date === date).toSorted(compareScheduleEvents);
    const last = ordered.findLastIndex(row => row.date === date);
    const following = ordered.findIndex(row => (row.date ?? '9999') > (date ?? '9999'));
    ordered.splice(last >= 0 ? last + 1 : following >= 0 ? following : ordered.length, 0, ...items);
  }
  const sections = [];
  for (const source of ordered) {
    if (!sections.length || sections.at(-1).date !== source.date) {
      sections.push({ date: source.date, key: `${source.date ?? 'undated'}:${source.id}`, sources: [] });
    }
    sections.at(-1).sources.push(source);
  }
  return sections;
}

// Map metadata (numbers, locations and verified connections) is retained, but
// presentation order is derived independently from every source start instant.
export function buildScheduleTimeline(rows, options = {}, query = '') {
  const route = buildRouteModel(rows, options);
  const search = query.trim().toLowerCase();
  const matches = row => !search || scheduleMatches(row, search);
  const days = [];
  const timelineGroups = [];
  const mapGroups = new Map(route.visitGroups.map(group => [group.id, group]));
  for (const { date, key, sources } of timelineSections(route.rows)) {
    const candidates = sources.filter(source => source.kind === 'candidate' && matches(source.row));
    const transfers = route.transfers.filter(source => source.date === date);
    const entries = [];
    for (const source of sources.filter(source => source.kind !== 'candidate')) {
      const mapGroup = mapGroups.get(source.groupId);
      if (mapGroup) {
        const previous = entries.at(-1);
        // Only chronologically adjacent activities can share a timeline card.
        // A meal, transfer or new visit between them must stay between them.
        if (previous?.type === 'visit' && previous.group.routeGroupId === mapGroup.id &&
            Number.isFinite(previous.group.events.at(-1).stamp) === Number.isFinite(source.stamp)) {
          previous.group.events.push(source);
          previous.group.activities.push(source.row);
          previous.group.eventIds.push(source.id);
        } else {
          const id = source.id === mapGroup.id ? mapGroup.id : `${mapGroup.id}:${source.id}`;
          entries.push({ type: 'visit', id, after: [], group: { ...mapGroup, id, routeGroupId: mapGroup.id,
            row: source.row, time: source.time, events: [source], activities: [source.row], eventIds: [source.id] } });
        }
      } else {
        const transfer = transfers.find(item => item.id === source.id);
        entries.push({ type: source.kind === 'transfer' ? 'transfer' : 'record', id: source.id, source,
          resolved: transfer?.resolved ?? false, fromId: transfer?.fromId, toId: transfer?.toId });
      }
    }
    timelineGroups.push(...entries.filter(entry => entry.type === 'visit').map(entry => entry.group));
    const visible = entries.filter(entry => entry.type === 'visit'
      ? entry.group.activities.some(matches) || transfers.some(item => item.resolved && matches(item.row) &&
        [item.fromId, item.toId].includes(entry.group.routeGroupId))
      : matches(entry.source.row));
    if (visible.length || candidates.length) days.push({ date, key, entries: visible, unplaced: [], candidates,
      warnings: sources.some(source => source.issue) ? [{ date, message: '일정 시각·기간 확인 필요' }] : [],
      planned: sources.some(source => source.stamp === null && validRouteOrder(source.row.routeOrder) !== null) });
  }
  const next = timelineGroups.flatMap(group => group.events.map(event => ({ ...event, group })))
    .filter(event => event.stamp !== null && event.stamp >= options.now && !['완료', '취소', '진행중'].includes(event.row.fields.진행상태))
    .toSorted(compareScheduleEvents)[0] ?? null;
  return { route, days, next };
}
