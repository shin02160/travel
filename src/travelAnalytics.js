const TABS = new Set(['overview', 'today', 'schedule', 'bookings', 'budgets', 'expenses', 'receipts', 'checklist', 'packing', 'shopping', 'photos', 'info']);
const PATHS = new Set(['/', '/access', ...[...TABS].map(tab => `/travel/${tab}`)]);

// Aggregate by screen only; never use a trip ID, title, search term or PIN.
export function analyticsPath(tab) {
  return TABS.has(tab) ? `/travel/${tab}` : null;
}

export function redactAnalyticsEvent(event) {
  if (event.type !== 'pageview') return null;
  try {
    const url = new URL(event.url);
    if (!['https:', 'http:'].includes(url.protocol) || !PATHS.has(url.pathname)) return null;
    return { type: 'pageview', url: `${url.origin}${url.pathname}` };
  } catch {
    return null;
  }
}
