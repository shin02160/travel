// Pure review projection: never writes or changes the application's expense totals.
export function confirmed(row, key) { const e = row.fieldEvidence?.[key]; return e?.confidenceStatus === 'confirmed' ? e.value : null; }
export function minorAmount(value, currency) {
  const digits = ['KRW', 'JPY'].includes(currency) ? 0 : ['CNY', 'MOP', 'HKD', 'USD', 'EUR', 'GBP'].includes(currency) ? 2 : null;
  if (digits === null || typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value) || value.length > 16 || (value.split('.')[1]?.length || 0) > digits) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0') || '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}
export const FINANCIAL_KINDS = { order: '주문표 · 실지출 제외', payment: '결제 완료', refund: '환불 완료', transfer: '환전·ATM · 실지출 제외' };
export function reviewLogFinance(rows, tripId) {
  const scoped = rows.filter(r => !r.deletedAt && r.tripId === tripId);
  const byId = new Map(scoped.map(r => [r.captureId, r]));
  const entries = scoped.filter(r => ['receipt', 'shopping'].includes(r.type) || r.fieldEvidence?.financialKind).map(row => {
    const kind = confirmed(row, 'financialKind'), currency = confirmed(row, 'currency');
    const amountMinor = minorAmount(confirmed(row, 'amount'), currency);
    const transactionId = confirmed(row, 'transactionId');
    const entry = { captureId: row.captureId, kind, currency, amountMinor, transactionId, issues: [], state: 'needs_review', contributionMinor: null,
      originalCaptureId: confirmed(row, 'originalCaptureId'), orderCaptureId: confirmed(row, 'orderCaptureId'), attachmentIds: [...row.attachmentIds] };
    if (!tripId) entry.issues.push('여행 지정 필요');
    if (['deferred', 'rejected'].includes(row.reviewState)) entry.issues.push('보류·제외 기록');
    if (!Object.hasOwn(FINANCIAL_KINDS, kind)) entry.issues.push('거래 구분 확인 필요');
    if (['order', 'transfer'].includes(kind)) {
      entry.state = entry.issues.length ? 'needs_review' : 'excluded';
      entry.contributionMinor = entry.issues.length ? null : 0;
      return entry;
    }
    if (amountMinor === null || amountMinor === 0) entry.issues.push('양수 실결제·환불 금액과 통화 확인 필요');
    if (typeof transactionId !== 'string' || !transactionId.trim()) entry.issues.push('거래 식별 근거 확인 필요');
    const files = row.attachments || row.files || [];
    if (row.attachmentIds.some(id => !files.some(a => a.attachmentId === id && a.uploadState === 'complete'))) entry.issues.push('원본 첨부 수신 미완료');
    if (entry.orderCaptureId) {
      const order = byId.get(entry.orderCaptureId);
      if (kind !== 'payment' || !order || confirmed(order, 'financialKind') !== 'order' || confirmed(order, 'currency') !== currency) entry.issues.push('같은 여행·통화의 주문표 연결 필요');
    }
    return entry;
  });
  // Transaction identifiers are case-sensitive. Multiple evidence files can refer to one event.
  const groups = new Map();
  for (const entry of entries.filter(e => ['payment', 'refund'].includes(e.kind) && typeof e.transactionId === 'string' && e.transactionId.trim())) {
    const key = JSON.stringify([entry.currency, entry.transactionId]);
    groups.set(key, [...(groups.get(key) || []), entry]);
  }
  for (const group of groups.values()) {
    const signatures = new Set(group.map(e => JSON.stringify([e.kind, e.amountMinor, e.originalCaptureId, e.orderCaptureId])));
    group.sort((a, b) => a.captureId.localeCompare(b.captureId));
    if (signatures.size > 1) { for (const e of group) e.issues.push('동일 거래 ID의 금액·구분·연결 충돌'); continue; }
    // A single incomplete/held duplicate must not silently authorize the other evidence.
    if (group.some(e => e.issues.length)) { for (const e of group) if (!e.issues.length) e.issues.push('동일 거래 자료 검토 필요'); continue; }
    for (const e of group.slice(1)) { e.state = 'duplicate_evidence'; e.canonicalCaptureId = group[0].captureId; e.contributionMinor = 0; }
  }
  for (const entry of entries.filter(e => e.kind === 'payment' && !e.issues.length && e.state !== 'duplicate_evidence')) {
    entry.state = 'reviewed'; entry.contributionMinor = entry.amountMinor;
  }
  const refunds = new Map();
  for (const entry of entries.filter(e => e.kind === 'refund' && e.state !== 'duplicate_evidence')) {
    const source = entries.find(e => e.captureId === entry.originalCaptureId);
    const original = source?.state === 'duplicate_evidence' ? entries.find(e => e.captureId === source.canonicalCaptureId) : source;
    if (!original || original.kind !== 'payment' || original.state !== 'reviewed' || original.currency !== entry.currency) entry.issues.push('같은 여행·통화의 확인된 원결제 연결 필요');
    if (!entry.issues.length) {
      entry.originalCaptureId = original.captureId;
      refunds.set(original.captureId, [...(refunds.get(original.captureId) || []), entry]);
    }
  }
  for (const [id, group] of refunds) {
    const paid = entries.find(e => e.captureId === id).amountMinor;
    const total = group.reduce((sum, e) => sum + BigInt(e.amountMinor), 0n);
    for (const e of group) {
      if (total > BigInt(paid)) e.issues.push('누적 환불이 원결제 금액 초과');
      else { e.state = 'reviewed'; e.contributionMinor = -e.amountMinor; }
    }
  }
  // A duplicate refund inherits the canonical refund's validation result.
  for (const e of entries.filter(e => e.state === 'duplicate_evidence')) {
    const canonical = entries.find(c => c.captureId === e.canonicalCaptureId);
    if (canonical?.issues.length) { e.state = 'needs_review'; e.issues.push('원거래 자료 검토 필요'); e.contributionMinor = null; }
  }
  const totals = new Map();
  for (const e of entries.filter(e => ['reviewed', 'duplicate_evidence'].includes(e.state))) {
    const total = totals.get(e.currency) || { currency: e.currency, paidMinor: 0, refundMinor: 0, netMinor: 0 };
    const value = BigInt(e.contributionMinor);
    total.paidMinor = BigInt(total.paidMinor) + (value > 0n ? value : 0n);
    total.refundMinor = BigInt(total.refundMinor) + (value < 0n ? -value : 0n);
    total.netMinor = BigInt(total.netMinor) + value;
    totals.set(e.currency, total);
  }
  const safeTotals = [...totals.values()].map(t => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'bigint' ? (v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : null) : v])));
  return { mode: 'review_only', applied: false, entries, totals: safeTotals, unresolvedCount: entries.filter(e => e.issues.length).length };
}
