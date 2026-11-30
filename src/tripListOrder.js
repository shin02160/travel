import { datePart } from './todaySchedule.js';

function statusOrder(status) {
  switch (status?.replace(/\s/g, '')) {
    case '여행중':
    case '진행중':
      return 0;
    case '완료':
    case '종료':
    case '취소':
      return 2;
    default:
      return 1;
  }
}

export function sortTripList(trips) {
  return trips.map(trip => ({
    trip,
    group: statusOrder(trip.fields.상태),
    start: datePart(trip.fields.여행기간),
  })).sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group;
    if (a.group === 0) return 0;
    if (!a.start || !b.start) return Number(!a.start) - Number(!b.start);
    return a.group === 2 ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start);
  })
    .map(({ trip }) => trip);
}
