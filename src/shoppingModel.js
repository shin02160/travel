import { checklistRows, priorityLabel } from './checklistModel.js';
import { checklistDue } from './checklistTiming.js';
import { formatRecordDateTime } from './dateDisplay.js';

export const SHOPPING_CATEGORIES = ['캐릭터·굿즈', '뷰티', '식품·차', '커피·차·음료', '생활·잡화', '의류·패션', '공연·팬용품', '온라인·배송', '기타'];
export const SHOPPING_TYPES = ['구매품목', '방문매장', '준비·배송'];
export const SHOPPING_FILTER = { query: '', status: '미완료', category: '', type: '', priority: '', sort: 'deadline' };
export const shoppingDone = row => row.fields.상태 === '완료';
export const shoppingCancelled = row => row.fields.상태 === '취소';
export const shoppingCategory = row => SHOPPING_CATEGORIES.includes(row.fields.분류) ? row.fields.분류 : '미분류';
export const shoppingType = row => SHOPPING_TYPES.includes(row.fields.유형) ? row.fields.유형 : '미지정';
export function shoppingSummary(rows) {
  const cancelled = rows.filter(shoppingCancelled).length;
  const total = rows.length - cancelled, done = rows.filter(shoppingDone).length;
  return { total, done, cancelled, percent: total ? Math.round(done / total * 100) : null,
    types: Object.fromEntries([...SHOPPING_TYPES, '미지정'].map(type => [type, rows.filter(row => shoppingType(row) === type).length])) };
}
export function shoppingRows(rows, saved, zone) {
  const filter = { ...SHOPPING_FILTER, ...saved };
  const matches = rows.filter(row => (filter.status === '전체' || (filter.status === '미완료' ? ['예정', '진행중'].includes(row.fields.상태) : row.fields.상태 === filter.status)) &&
    (!filter.category || shoppingCategory(row) === filter.category) && (!filter.type || shoppingType(row) === filter.type) &&
    (!filter.priority || priorityLabel(row) === filter.priority) &&
    (!filter.query.trim() || [row.title, ...Object.values(row.fields)].some(value => typeof value === 'string' && value.toLowerCase().includes(filter.query.trim().toLowerCase()))));
  // The shared ordering is presentation only: shopping never uses packing's
  // checkbox or contributes to the ordinary checklist's preparation denominator.
  const sortedIds = checklistRows(matches.map(row => ({ ...row, fields: { ...row.fields, 분류: null } })),
    { group: '전체', state: '전체', sort: filter.sort }, { zone }).map(row => row.id);
  const byId = new Map(matches.map(row => [row.id, row]));
  return sortedIds.map(id => byId.get(id)).sort((a, b) => Number(shoppingCancelled(a)) - Number(shoppingCancelled(b)));
}
export function shoppingGroups(rows) {
  return [...SHOPPING_CATEGORIES, '미분류'].flatMap(category => {
    const items = rows.filter(row => shoppingCategory(row) === category);
    return items.length ? [{ category, rows: items, ...shoppingSummary(items) }] : [];
  });
}
export function shoppingDate(row, now, zone) {
  if (row.deadline?.start || row.fields.기한) {
    const due = shoppingCancelled(row) ? null : checklistDue({ ...row, fields: { ...row.fields, 분류: null } }, now, zone);
    return { text: formatRecordDateTime(row.fields.기한 || [row.deadline.start, row.deadline.end].filter(Boolean).join(' ~ '), row, zone, '기한'), due, kind: 'deadline' };
  }
  const planned = row.purchaseDate?.start || row.fields.구매예정일;
  return planned ? { text: `구매 예정 ${formatRecordDateTime(row.fields.구매예정일 || [row.purchaseDate.start, row.purchaseDate.end].filter(Boolean).join(' ~ '), row, zone, '구매예정일')}`, due: null, kind: 'planned' }
    : { text: '기한 미지정', due: null, kind: 'none' };
}
