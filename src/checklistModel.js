import { datePart, scheduleTiming } from './todaySchedule.js';
import { validZone } from './destinationCities.js';

export const PRIORITIES = { 높음: '필수', 보통: '중요', 낮음: '선택' };
export const MANAGEMENT = ['실행 항목', '택배·수령', '맛집·카페 후보', '쇼핑 후보', '관광 후보'];
export const DEFAULT_CHECKLIST_FILTERS = { query: '', managementCategory: '전체', state: '전체', priority: '', phase: '', category: '', sort: 'priority' };
export const completionField = row => row.fields.분류 === '준비물' ? 'packed' : 'status';
export const checklistDone = row => completionField(row) === 'packed' ? row.fields['준비 완료'] === true : row.fields.상태 === '완료';
export const checklistState = row => checklistDone(row) ? '완료' : completionField(row) === 'packed'
  ? row.fields.상태 === '진행중' ? '진행중' : '예정' : row.fields.상태 || '미지정';
export const priorityLabel = row => Object.hasOwn(PRIORITIES, row.fields.우선순위) ? PRIORITIES[row.fields.우선순위] : '미지정';
export const management = row => MANAGEMENT.includes(row.fields['관리 구분']) ? row.fields['관리 구분'] : '미분류';
export const checklistCandidate = row => MANAGEMENT.slice(2).includes(management(row));

export function normalizeChecklistFilters(saved = {}, rows) {
  const filter = { ...DEFAULT_CHECKLIST_FILTERS, ...saved };
  const legacy = saved.managementCategory === undefined;
  filter.managementCategory = saved.managementCategory ?? (saved.group === '기본' ? '전체' : saved.group) ?? '전체';
  if (!['전체', ...MANAGEMENT, '미분류'].includes(filter.managementCategory)) filter.managementCategory = '전체';
  if (legacy && saved.group === '기본' && saved.state === '미완료') filter.state = '전체';
  if (rows && filter.category && !rows.some(row => row.fields.분류 === filter.category)) filter.category = '';
  delete filter.group;
  return filter;
}

// Only trustworthy, single-parent, acyclic links hide a child from the root list.
export function checklistHierarchy(rows) {
  const byId = new Map(rows.map(row => [row.id, row]));
  const parent = new Map();
  const warnings = new Set();
  for (const row of rows) {
    const ids = row.parentIds ?? [];
    if (row.relationIncomplete || row.parentRelationUncertain || ids.length > 1 || ids.some(id => !byId.has(id) || id === row.id)) warnings.add(row.id);
    else if (ids.length === 1) parent.set(row.id, ids[0]);
  }
  for (const row of rows) {
    const path = new Set();
    let id = row.id;
    while (parent.has(id)) {
      if (path.has(id)) { for (const entry of path) warnings.add(entry); break; }
      path.add(id); id = parent.get(id);
    }
  }
  for (const id of warnings) parent.delete(id);
  return { roots: rows.filter(row => !parent.has(row.id)), children: id => rows.filter(row => parent.get(row.id) === id), warnings };
}

function deadline(row, zone) {
  const raw = row.deadline?.end || row.deadline?.start || row.fields.기한?.split(' ~ ').at(-1);
  if (!datePart(raw)) return Infinity;
  if (!raw.includes('T') && !validZone(zone)) return Date.parse(`${raw}T23:59:59Z`);
  const timing = scheduleTiming({ fields: {}, date: { start: raw.includes('T') ? raw : `${raw}T23:59:59`, timeZone: row.deadline?.timeZone } }, zone);
  return timing.stamp ?? Infinity;
}
const compareDeadlines = (a, b, zone) => {
  const from = deadline(a, zone), to = deadline(b, zone);
  return from === to ? 0 : from < to ? -1 : 1;
};
const priorityRank = row => ['높음', '보통', '낮음'].indexOf(row.fields.우선순위) < 0 ? 3 : ['높음', '보통', '낮음'].indexOf(row.fields.우선순위);
export function checklistRows(rows, supplied = {}, { zone } = {}) {
  const filter = normalizeChecklistFilters(supplied, rows);
  return rows.filter(row => {
    const group = management(row);
    const groupMatch = filter.managementCategory === '전체' || group === filter.managementCategory;
    return groupMatch && (filter.state === '전체' || (filter.state === '미완료' ? !checklistDone(row) : checklistState(row) === filter.state)) &&
      (!filter.priority || priorityLabel(row) === filter.priority) && (!filter.phase || row.fields.단계 === filter.phase) &&
      (!filter.category || row.fields.분류 === filter.category) &&
      (!filter.query || `${row.title} ${Object.values(row.fields).join(' ')}`.toLowerCase().includes(filter.query.trim().toLowerCase()));
  }).sort((a, b) => Number(checklistDone(a)) - Number(checklistDone(b)) ||
    (filter.sort === 'deadline' ? compareDeadlines(a, b, zone) || priorityRank(a) - priorityRank(b)
      : priorityRank(a) - priorityRank(b) || compareDeadlines(a, b, zone)) || a.id.localeCompare(b.id));
}
export function checklistSummary(rows) {
  const hierarchy = checklistHierarchy(rows);
  const execution = hierarchy.roots.filter(row => !hierarchy.warnings.has(row.id) && ['실행 항목', '택배·수령'].includes(management(row)));
  const done = execution.filter(row => row.fields.상태 === '완료').length;
  return { total: execution.length, done, percent: execution.length ? Math.round(done / execution.length * 100) : null,
    required: execution.filter(row => row.fields.상태 !== '완료' && row.fields.우선순위 === '높음').length };
}
