import { validZone, zoneOffset } from './destinationCities.js';

// These are location labels, not guesses from the viewer's clock or itinerary notes.
// Keep departure and arrival locations separate for cross-border transfers.
function locationZone(row, endpoint) {
  for (const text of [row.fields?.장소, row.location, row.briefing?.location, row.title]) {
    if (typeof text !== 'string') continue;
    const stops = text.split(/\s*(?:→|➜|->)\s*/);
    const stop = endpoint === 'end' ? stops.at(-1) : stops[0];
    if (/인천|광명|서울|부산|목포|대한민국|한국|\b(?:ICN|Seoul|Incheon|Busan|Korea)\b/i.test(stop)) return 'Asia/Seoul';
    if (/마카오|澳门|澳門|\b(?:Macau|Macao|MFM|COTAI)\b/i.test(stop)) return 'Asia/Macau';
    if (/광저우|주하이|상하이|중국|广州|廣州|珠海|上海|中国|中國|\b(?:Guangzhou|Zhuhai|Shanghai|China|CAN)\b/i.test(stop)) return 'Asia/Shanghai';
  }
  return null;
}

export function scheduleTimeZone(row, tripZone, endpoint = 'start') {
  const explicit = row.date?.timeZone;
  if (explicit !== null && explicit !== undefined && !validZone(explicit)) {
    return { zone: null, label: '시간대 확인 필요', source: '일정 설정', notice: '일정의 시간대 설정을 확인해 주세요.', invalid: true };
  }
  const sourceUTC = ['UTC', 'Etc/UTC', 'Etc/GMT'].includes(explicit);
  const location = locationZone(row, endpoint);
  const cityZone = validZone(row.city?.zone) ? row.city.zone : null;
  const fallback = location ?? cityZone ?? (validZone(tripZone) ? tripZone : sourceUTC ? 'UTC' : null);
  const source = location ? '일정 장소' : cityZone ? '일정 방문 도시' : '여행 기본 도시';
  const arrivalZone = endpoint === 'end' && location && location !== locationZone(row, 'start');
  if (explicit && !sourceUTC && !arrivalZone) return { zone: explicit, label: explicit, source: '일정 설정', notice: null, invalid: false };
  const start = endpoint === 'end'
    ? row.date?.end ?? row.fields?.일시?.split(' ~ ')[1]
    : row.date?.start ?? row.fields?.일시?.split(' ~ ')[0];
  const offset = typeof start === 'string' && /[T ]\d{2}:\d{2}/.test(start)
    ? start.match(/(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i)?.[1] : null;
  // Notion serializes instants in UTC. Z/+00:00 is not the event's local zone.
  const utc = offset && /^(?:Z|[+-]00:00)$/i.test(offset);
  if (fallback && (!offset || utc || location)) return { zone: fallback, label: fallback, source,
    notice: row.cityIssue ?? null, invalid: false };
  // Preserve an explicit non-UTC source clock when no location establishes a
  // different display zone. Missing city metadata must not shift good records.
  if (offset) {
    const seconds = utc ? 0 : (Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4))) * 60 * (offset[0] === '-' ? -1 : 1);
    const stamp = Date.parse(start);
    const matchingCity = fallback && Number.isFinite(stamp) && zoneOffset(stamp, fallback) === seconds;
    return { zone: matchingCity ? fallback : null, label: matchingCity ? fallback : utc ? 'UTC' : `UTC${offset}`,
      source: '일정 UTC 오프셋', notice: fallback && !matchingCity ? '일정 원본과 도시의 시간대가 다릅니다. 원본 시각을 유지합니다.' : null, invalid: false };
  }
  return { zone: fallback, label: fallback ?? '시간대 확인 필요', source: fallback ? source : null,
    notice: row.cityIssue ?? (!fallback ? '일정 또는 여행의 도시·시간대 설정을 확인해 주세요.' : null), invalid: false };
}
