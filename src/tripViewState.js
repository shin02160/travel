import { datePart } from './todaySchedule.js';
import { validGroupHistory } from './journeyNavigation.js';
import { DEFAULT_CHECKLIST_FILTERS, MANAGEMENT, PRIORITIES, normalizeChecklistFilters } from './checklistModel.js';
import { SHOPPING_FILTER, SHOPPING_CATEGORIES, SHOPPING_TYPES } from './shoppingModel.js';

const TABS = ['overview', 'today', 'schedule', 'bookings', 'budgets', 'expenses', 'receipts', 'checklist', 'packing', 'shopping'];
const ITEM_KEY = /^(bookings|checklist|shopping|expenses):[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const storageKey = tripId => `travel:view:v1:${tripId}`;

export function readTripViewState(tripId, storage) {
  let saved;
  try {
    saved = JSON.parse(storage.getItem(storageKey(tripId)));
  } catch {
    saved = null;
  }
  const filters = Object.fromEntries(TABS.map(tab => {
    const filter = saved?.filters?.[tab];
    return [tab, {
      query: typeof filter?.query === 'string' ? filter.query : '',
      category: typeof filter?.category === 'string' ? filter.category : null,
      ...(tab === 'expenses' && { costType: typeof filter?.costType === 'string' ? filter.costType : null }),
      ...(['checklist', 'shopping'].includes(tab) && { status: typeof filter?.status === 'string' ? filter.status : null,
        order: filter?.order === 'incomplete' ? 'incomplete' : 'original' }),
    }];
  }));
  const period = saved?.expensePeriod;
  const opened = Array.isArray(saved?.opened) ? saved.opened.filter(id => typeof id === 'string' && ITEM_KEY.test(id)) : [];
  return {
    shoppingFilter: Object.fromEntries(Object.entries(SHOPPING_FILTER).map(([key, fallback]) => {
      const legacy = saved?.filters?.shopping;
      const value = saved?.shoppingFilter?.[key] ?? (key === 'query' ? legacy?.query : key === 'status' && legacy ? legacy.status ?? '전체' : key === 'category' ? legacy?.category : undefined);
      const choices = { status: ['전체', '미완료', '예정', '진행중', '완료', '취소'], category: ['', ...SHOPPING_CATEGORIES, '미분류'],
        type: ['', ...SHOPPING_TYPES, '미지정'], priority: ['', ...Object.values(PRIORITIES), '미지정'], sort: ['deadline', 'priority'] };
      return [key, typeof value === 'string' && value.length <= 500 && (!choices[key] || choices[key].includes(value)) ? value : fallback];
    })),
    shoppingSelected: typeof saved?.shoppingSelected === 'string' && ITEM_KEY.test(`shopping:${saved.shoppingSelected}`) ? saved.shoppingSelected : null,
    shoppingCollapsed: Array.isArray(saved?.shoppingCollapsed) ? [...new Set(saved.shoppingCollapsed.filter(value => [...SHOPPING_CATEGORIES, '미분류'].includes(value)))] : null,
    checklistFilter: Object.fromEntries(Object.entries(DEFAULT_CHECKLIST_FILTERS).map(([key, fallback]) => {
      const legacy = saved?.filters?.checklist;
      const migrated = normalizeChecklistFilters(saved?.checklistFilter ?? { query: legacy?.query ?? '', category: legacy?.category ?? '' });
      const value = migrated[key];
      const options = { managementCategory: ['전체', ...MANAGEMENT, '미분류'], state: ['미완료', '전체', '예정', '진행중', '완료'],
        priority: ['', '필수', '중요', '선택', '미지정'], sort: ['priority', 'deadline'] };
      return [key, typeof value === 'string' && value.length <= 500 && (!options[key] || options[key].includes(value)) ? value : fallback];
    })),
    checklistSelected: typeof saved?.checklistSelected === 'string' && ITEM_KEY.test(`checklist:${saved.checklistSelected}`) ? saved.checklistSelected : null,
    navGroups: validGroupHistory(saved?.navGroups),
    filters,
    scheduleView: saved?.scheduleView === 'map' ? 'map' : 'timeline',
    todayView: saved?.todayView === 'map' ? 'map' : 'timeline',
    shoppingView: saved?.shoppingView === 'collection' ? 'collection' : 'list',
    routeDate: saved?.routeDate === 'all' || (typeof saved?.routeDate === 'string' && saved.routeDate === datePart(saved.routeDate)) ? saved.routeDate : null,
    expenseView: saved?.expenseView === 'statistics' ? 'statistics' : 'history',
    expensePeriod: { start: datePart(period?.start) ?? '', end: datePart(period?.end) ?? '' },
    expenseDrilldown: saved?.expenseDrilldown === true,
    opened,
  };
}

export function saveTripViewState(tripId, state, storage) {
  try {
    storage.setItem(storageKey(tripId), JSON.stringify(state));
  } catch {
    // Browser storage may be blocked or full; the current screen remains usable.
  }
}
