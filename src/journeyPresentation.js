import { sortTripList } from './tripListOrder.js';
import { tripCalendar } from './todaySchedule.js';

export function journeyStage(trip) {
  const status = trip.fields.상태?.replace(/\s/g, '');
  if (['여행중', '진행중'].includes(status)) return 'active';
  if (['완료', '종료'].includes(status)) return 'completed';
  if (status === '취소') return 'cancelled';
  return 'planned';
}

export function journeyCountdown(trip, now) {
  const { start, today } = tripCalendar(trip, now);
  if (journeyStage(trip) !== 'planned' || !start || !today) return null;
  const days = Math.round((Date.parse(start) - Date.parse(today)) / 86400000);
  return days > 0 ? `D-${days}` : days === 0 ? '출발일' : '출발일 지남 · 상태 확인';
}

export function journeyCollection(trips) {
  const sorted = sortTripList(trips);
  const groups = Object.fromEntries(['active', 'planned', 'completed', 'cancelled'].map(stage =>
    [stage, sorted.filter(trip => journeyStage(trip) === stage)]));
  return { ...groups, featured: groups.active[0] ?? groups.planned[0] ?? null };
}
