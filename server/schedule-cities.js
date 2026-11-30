import { calendarZone } from '../src/destinationCities.js';
import { publicCity } from './notion-cities.js';

// Resolve only from cities already linked to this trip. Never follow arbitrary
// schedule relations or expose raw Notion IDs to the client.
export function linkedCity(property, cities) {
  if (property === undefined) return { city: null, issue: null };
  if (property?.type !== 'relation' || property.has_more !== false || !Array.isArray(property.relation)) {
    return { city: null, issue: '도시 관계 설정을 확인해 주세요.' };
  }
  const ids = [...new Set(property.relation.map(item => item?.id))];
  if (!ids.length) return { city: null, issue: null };
  const city = ids.length === 1 ? cities.find(item => item.notionId === ids[0]) : null;
  return city ? { city: publicCity(city), issue: null } : { city: null, issue: '여행에 연결된 도시 하나를 선택해 주세요.' };
}

export function tripCityCalendar(page, cities, start, end = start) {
  const { city, issue } = linkedCity(page.properties['기본 도시'], cities);
  return { defaultCity: city, defaultCityIssue: issue,
    calendarZone: issue ? null : city?.zone ?? calendarZone(cities, start, end) };
}
