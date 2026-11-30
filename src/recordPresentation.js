const SUMMARY_FIELDS = {
  bookings: ['예약유형', '이용일'], checklist: ['분류', '기한', '단계'],
  shopping: ['분류', '매장', '구매예정일', '추천품목'], expenses: ['통화', '현지 금액', '원화 확정액', '결제일', '결제자', '결제수단'],
};

export function recordPresentation(tab, fields, statusFields = []) {
  const names = SUMMARY_FIELDS[tab];
  if (!names) return { expandable: false, summary: Object.fromEntries(Object.entries(fields).filter(([name]) => !statusFields.includes(name))), details: {} };
  const summary = Object.fromEntries(names.filter(name => fields[name] !== null && fields[name] !== undefined && fields[name] !== '')
    .map(name => [name, fields[name]]));
  const details = Object.fromEntries(Object.entries(fields).filter(([name]) => !Object.hasOwn(summary, name) && !statusFields.includes(name)));
  return { expandable: true, summary, details };
}
