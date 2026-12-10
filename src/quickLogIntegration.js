import { logError, UUID } from './quickLogModel.js';

const TARGETS = ['schedule', 'place', 'visit', 'expense', 'receipt', 'meal', 'food', 'water'];
export { confirmed, minorAmount } from './quickLogFinancial.js';
import { confirmed, minorAmount, reviewLogFinance } from './quickLogFinancial.js';
export function duplicateLogCandidates(row, existing) {
  // A repeated brand, amount or photograph alone is never a merge instruction.
  const transaction = confirmed(row, 'transactionId');
  return existing.filter(other => other.tripId === row.tripId && other.captureId !== row.captureId &&
    (transaction && transaction === confirmed(other, 'transactionId') || row.mealSessionId && row.mealSessionId === other.mealSessionId))
    .map(other => ({ captureId: other.captureId, reason: transaction && transaction === confirmed(other, 'transactionId') ? 'transaction_id' : 'meal_session', action: 'review_link' }));
}
export function planLogTargets(row, targets = [], contextRows = [row]) {
  if (!Array.isArray(targets) || targets.some(t => !TARGETS.includes(t)) || new Set(targets).size !== targets.length) throw logError('invalid_targets');
  const issues = [];
  const financial = reviewLogFinance(contextRows, row.tripId);
  const transaction = financial.entries.find(e => e.captureId === row.captureId);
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
    if (target === 'expense' && (!transaction || transaction.state !== 'reviewed')) required.push(...(transaction?.issues.length ? transaction.issues : ['주문·환전·중복 자료는 실지출 생성 대상이 아닙니다.']));
    if (target === 'receipt' && !row.attachmentIds.length) required.push('원본 영수증');
    const sourceKey = `TQL:${row.captureId}:${target}`;
    return { target, sourceKey, intent: target === 'place' || target === 'meal' && UUID.test(value('mealRecordId')) ? 'link' : 'create',
      targetRecordId: target === 'place' ? value('placeId') : target === 'meal' ? value('mealRecordId') : null,
      state: required.length || issues.length ? 'needs_review' : 'ready_for_adapter', required,
      projection: { tripId: row.tripId, occurredAtUtc: row.occurredAtUtc, localDate: row.localDate, timeZone: row.timeZone,
        timePrecision: row.timePrecision, originalText: row.rawText, amountMinor: target === 'expense' ? minorAmount(value('amount'), value('currency')) : null,
        financialKind: value('financialKind'), originalCaptureId: transaction?.originalCaptureId || null, orderCaptureId: value('orderCaptureId'), contributionMinor: target === 'expense' ? transaction?.contributionMinor ?? null : null,
        currency: value('currency'), paidKrw: value('paidKrw'), paymentChannel: value('paymentChannel'), fundingMethod: value('fundingMethod'),
        nutrition: null, waterMl: null, sharing: false, preserveFields: ['기존 계획', '원화 확정액', '공유 여부', '사용자 평가', '강사 의견', '정산여부'] } };
  });
  return { plans, issues, financial, writesEnabled: false };
}
