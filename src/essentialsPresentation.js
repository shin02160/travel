import { dateInZone, scheduleTiming } from './todaySchedule.js';
import { validZone } from './destinationCities.js';

const STATUS_RANK = new Map([['진행중', 0], ['예정', 1], ['완료', 2]]);

function deadlineKey(row, zone) {
  const value = row.deadline ?? (typeof row.fields.기한 === 'string' ? row.fields.기한.split(' ~ ')[0] : null);
  const date = typeof value === 'string' ? { start: value } : value;
  const timing = scheduleTiming({ fields: {}, date }, zone);
  if (timing.issue || (!timing.time && timing.start !== timing.day)) return null;
  return { day: dateInZone(timing.start, validZone(zone) ? zone : timing.zone), stamp: timing.stamp ?? Infinity };
}

export function essentialsRows(rows, { status = null, zone = null } = {}) {
  const filtered = rows.filter(row => status === null || (status === '미완료'
    ? !['완료', '취소'].includes(row.fields.상태) : row.fields.상태 === status));
  const rank = row => STATUS_RANK.get(row.fields.상태?.replaceAll(' ', '')) ?? 3;
  const deadlines = new Map(filtered.map(row => [row, rank(row) < 2 ? deadlineKey(row, zone) : null]));
  return filtered.toSorted((a, b) => {
    const group = rank(a) - rank(b);
    if (group || rank(a) >= 2) return group;
    const first = deadlines.get(a), second = deadlines.get(b);
    if (!first || !second) return Number(!first) - Number(!second);
    return first.day.localeCompare(second.day) || (first.stamp === second.stamp ? 0 : first.stamp - second.stamp);
  });
}

export function recordSearch(row, search, tab) {
  const values = ['shopping', 'checklist'].includes(tab)
    ? [row.title, ...['매장', '위치', '추천품목', '유형', '메모'].map(key => row.fields[key])] : [row.title];
  return values.some(value => typeof value === 'string' && value.toLowerCase().includes(search));
}

export function completedFootprints(groups) {
  return groups.flatMap(group => {
    const events = group.events.filter(event => event.row.fields.진행상태 === '완료');
    return events.length ? [{ ...group, events, activities: events.map(event => event.row) }] : [];
  });
}
