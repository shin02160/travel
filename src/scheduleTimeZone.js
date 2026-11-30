import { validZone, zoneOffset } from './destinationCities.js';

export function scheduleTimeZone(row, tripZone) {
  const explicit = row.date?.timeZone;
  const fallback = row.city?.zone ?? tripZone;
  const source = row.city ? '일정 방문 도시' : '여행 기본 도시';
  const start = row.date?.start ?? row.fields.일시?.split(' ~ ')[0];
  if (explicit !== null && explicit !== undefined) return validZone(explicit)
    ? { zone: explicit, label: explicit, source: '일정 설정', notice: null, invalid: false }
    : { zone: null, label: '시간대 확인 필요', source: '일정 설정', notice: '일정의 시간대 설정을 확인해 주세요.', invalid: true };

  // An ISO offset is an explicit source-time setting too. Never relabel it
  // as a different destination zone or shift the source's stored local clock.
  const offset = typeof start === 'string' && start.includes('T') ? start.match(/(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i)?.[1] : null;
  if (offset) {
    const seconds = offset.toUpperCase() === 'Z' ? 0 : (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4))) * 60 * (offset[0] === '-' ? -1 : 1);
    const stamp = Date.parse(start);
    const matchingCity = validZone(fallback) && Number.isFinite(stamp) && zoneOffset(stamp, fallback) === seconds;
    return { zone: matchingCity ? fallback : null, label: matchingCity ? fallback : seconds === 0 ? 'UTC' : `UTC${offset}`,
      source: '일정 UTC 오프셋', notice: validZone(fallback) && !matchingCity ? '일정 원본과 도시의 시간대가 다릅니다. 원본 시각을 유지합니다.' : null, invalid: false };
  }
  return { zone: validZone(fallback) ? fallback : null, label: validZone(fallback) ? fallback : '시간대 확인 필요',
    source: validZone(fallback) ? source : null,
    notice: row.cityIssue ?? (!validZone(fallback) ? '일정 또는 여행의 도시·시간대 설정을 확인해 주세요.' : null), invalid: false };
}
