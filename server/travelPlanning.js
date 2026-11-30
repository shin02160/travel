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

export function safeInfoUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') ? url.href : null;
  } catch { return null; }
}

export function visitPlanning(properties) {
  const text = name => properties[name]?.type === 'rich_text' ? propertyValue(properties[name])?.trim() || null : null;
  const kind = properties['계획 구분']?.type === 'select' ? properties['계획 구분'].select?.name : null;
  const relation = properties['대체 대상'];
  return {
    planKind: kind === '후보' ? 'candidate' : kind === '대체안' ? 'alternative' : 'confirmed',
    alternativeCondition: text('대체 조건'),
    alternativeForIds: relation?.type === 'relation' && !relation.has_more && Array.isArray(relation.relation)
      ? relation.relation.map(item => item.id) : [],
    visitInfo: {
      hours: text('영업시간'), closed: text('휴무일'), cost: text('예상 비용'),
      transport: text('이동수단'), duration: text('소요시간'),
      source: properties['안내 출처']?.type === 'url' ? safeInfoUrl(properties['안내 출처'].url) : null,
      checkedAt: notionDate(properties['정보 확인일']),
    },
  };
}
