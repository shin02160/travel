export const JOURNEY_GROUPS = [
  { id: 'overview', label: '개요', icon: 'compass', tabs: ['overview'] },
  { id: 'schedule', label: '일정', icon: 'calendar', tabs: ['today', 'schedule'] },
  { id: 'prepare', label: '준비', icon: 'check', tabs: ['bookings', 'checklist', 'packing', 'shopping', 'info'] },
  { id: 'spending', label: '지출', icon: 'wallet', tabs: ['budgets', 'expenses', 'receipts'] },
  { id: 'memories', label: '기록', icon: 'image', tabs: ['photos', ...(import.meta.env?.VITE_TRAVEL_LOG_ENABLED === 'true' ? ['quicklog', 'inbox'] : [])] },
];
export const journeyGroup = tab => JOURNEY_GROUPS.find(group => group.tabs.includes(tab));
export function journeyTabHref(hash, tab) {
  if (!journeyGroup(tab)) return null;
  const params = new URLSearchParams(typeof hash === 'string' ? hash.replace(/^#/, '') : '');
  params.set('tab', tab);
  return `#${params}`;
}
export function groupDestination(group, selected, history = {}) {
  return group.tabs.includes(selected) ? selected : group.tabs.includes(history[group.id]) ? history[group.id] : group.tabs[0];
}
export function validGroupHistory(value) {
  return Object.fromEntries(JOURNEY_GROUPS.filter(group => group.tabs.includes(value?.[group.id])).map(group => [group.id, value[group.id]]));
}
