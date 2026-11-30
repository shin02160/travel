import { propertyValue } from './notion-reader.js';

export function notionDate(property) {
  const date = property?.type === 'date' ? property.date : null;
  return typeof date?.start === 'string' ? { start: date.start, end: date.end ?? null, timeZone: date.time_zone ?? null } : null;
}

export function bookingBriefing(properties) {
  return {
    reservationDeadline: notionDate(properties['예약기한']),
    cancellationDeadline: notionDate(properties['취소기한']),
    useDate: notionDate(properties.이용일),
    location: propertyValue(properties.장소),
    address: propertyValue(properties.예약유형) === '숙소'
      ? propertyValue(properties['숙소 주소']) || propertyValue(properties['장소 주소']) || null : null,
  };
}
