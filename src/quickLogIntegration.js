import { logError, UUID } from './quickLogModel.js';

const TARGETS = ['schedule', 'place', 'visit', 'expense', 'receipt', 'meal', 'food', 'water'];
export function confirmed(row, key) { const e = row.fieldEvidence?.[key]; return e?.confidenceStatus === 'confirmed' ? e.value : null; }
export function minorAmount(value, currency) {
  const digits = ['KRW', 'JPY'].includes(currency) ? 0 : ['CNY', 'MOP', 'HKD', 'USD', 'EUR', 'GBP'].includes(currency) ? 2 : null;
  if (digits === null || typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value) || value.length > 16 || (value.split('.')[1]?.length || 0) > digits) return null;
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(BigInt(whole) * 10n ** BigInt(digits) + BigInt(fraction.padEnd(digits, '0') || '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}
export function duplicateLogCandidates(row, existing) {
  // A repeated brand, amount or photograph alone is never a merge instruction.
  const transaction = confirmed(row, 'transactionId');
  return existing.filter(other => other.tripId === row.tripId && other.captureId !== row.captureId &&
    (transaction && transaction === confirmed(other, 'transactionId') || row.mealSessionId && row.mealSessionId === other.mealSessionId))
    .map(other => ({ captureId: other.captureId, reason: transaction && transaction === confirmed(other, 'transactionId') ? 'transaction_id' : 'meal_session', action: 'review_link' }));
}
export function planLogTargets(row, targets = []) {
  if (!Array.isArray(targets) || targets.some(t => !TARGETS.includes(t)) || new Set(targets).size !== targets.length) throw logError('invalid_targets');
  const issues = [];
  if (!row.tripId) issues.push('여행을 지정해 주세요.');
  if (row.reviewState === 'deferred' || row.reviewState === 'rejected') issues.push('보류·제외 기록은 반영하지 않습니다.');
  if (row.attachmentIds.some(id => !row.attachments?.some(a => a.attachmentId === id && a.uploadState === 'complete'))) issues.push('원본 첨부가 아직 모두 수신되지 않았습니다.');
  const value = key => confirmed(row, key);
  const plans = targets.map(target => {
    const required = [];
    if (['schedule', 'visit', 'meal'].includes(target) && (!row.occurredAtUtc || ['unknown', 'date_only'].includes(row.timePrecision))) required.push('실제 시각 또는 날짜만 기록하는 대상 스키마 확인');
    if (target === 'place' && !UUID.test(value('placeId'))) required.push('확인된 기존 지점 ID');
    if (target === 'visit' && (value('visitConfirmed') !== true || !UUID.test(value('placeId')) || ['online', 'delivery'].includes(value('visitMode')))) required.push('현장 방문 확인·지점 관계');
    if (['meal', 'food', 'water'].includes(target) && value('consumed') !== true) required.push('실제 개인 섭취 확인');
    if (['food', 'water'].includes(target)) required.push('섭취량·영양·수분 스키마 및 근거 검토');
    if (target === 'expense' && (minorAmount(value('amount'), value('currency')) === null || !value('transactionId'))) required.push('실결제 금액·통화·거래 식별 근거');
    if (target === 'receipt' && !row.attachmentIds.length) required.push('원본 영수증');
    const sourceKey = `TQL:${row.captureId}:${target}`;
    return { target, sourceKey, intent: target === 'place' || target === 'meal' && UUID.test(value('mealRecordId')) ? 'link' : 'create',
      targetRecordId: target === 'place' ? value('placeId') : target === 'meal' ? value('mealRecordId') : null,
      state: required.length || issues.length ? 'needs_review' : 'ready_for_adapter', required,
      projection: { tripId: row.tripId, occurredAtUtc: row.occurredAtUtc, localDate: row.localDate, timeZone: row.timeZone,
        timePrecision: row.timePrecision, originalText: row.rawText, amountMinor: target === 'expense' ? minorAmount(value('amount'), value('currency')) : null,
        currency: value('currency'), paidKrw: value('paidKrw'), paymentChannel: value('paymentChannel'), fundingMethod: value('fundingMethod'),
        nutrition: null, waterMl: null, sharing: false, preserveFields: ['기존 계획', '원화 확정액', '공유 여부', '사용자 평가', '강사 의견', '정산여부'] } };
  });
  return { plans, issues, writesEnabled: false };
}
