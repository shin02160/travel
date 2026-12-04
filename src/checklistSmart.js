import { checklistDue, checklistPhase, localChecklistDate } from './checklistTiming.js';
import { checklistDone, management } from './checklistModel.js';
import { datePart } from './todaySchedule.js';

// This groups the already filtered list; it never changes Notion classification
// or hides another phase's work. Candidate and legacy records stay separate.
export function smartChecklistGroups(rows, trip, now, zone) {
  const phase = checklistPhase(trip, now, zone);
  const today = localChecklistDate(now, zone);
  const [start, end = start] = trip.fields.여행기간?.split(' ~ ').map(datePart) ?? [];
  const heading = phase === '출발전' ? '출발 전 준비' : phase === '귀국후' ? '귀국 후 정리'
    : today === end ? '귀국 전 확인' : today === start ? '여행 당일 확인' : '여행 중 확인';
  const urgent = [], relevant = [], rest = [];
  for (const row of rows) {
    const execution = ['실행 항목', '택배·수령'].includes(management(row)) && !checklistDone(row);
    const due = execution && checklistDue(row, now, zone);
    if (due && !due.issue && (due.overdue || due.days <= 1)) urgent.push({ row, due });
    else if (execution && phase && row.fields.단계 === phase) relevant.push(row);
    else rest.push(row);
  }
  urgent.sort((a, b) => a.due.days - b.due.days);
  return [
    { id: 'urgent', label: '오늘·기한 임박', rows: urgent.map(entry => entry.row) },
    { id: 'phase', label: heading, rows: relevant },
    { id: 'other', label: phase ? '그 밖의 항목' : '전체 항목', rows: rest },
  ].filter(group => group.rows.length);
}
