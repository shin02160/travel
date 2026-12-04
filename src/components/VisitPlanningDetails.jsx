import { formatDateTime } from '../dateDisplay.js';

const LABELS = { hours: '영업시간', closed: '휴무일', cost: '예상 비용', transport: '이동수단', duration: '소요시간' };

export default function VisitPlanningDetails({ info, timeZone }) {
  if (!info) return null;
  return <>
    {Object.entries(LABELS).map(([key, label]) => info[key] && <div key={key}><dt>{label}</dt><dd>{info[key]}</dd></div>)}
    {info.checkedAt?.start && <div><dt>정보 확인일</dt><dd>{formatDateTime(info.checkedAt.start, { timeZone: info.checkedAt.timeZone ?? timeZone })}</dd></div>}
    {info.source && <div className="travel-field-wide"><dt>안내 출처</dt><dd><a href={info.source} target="_blank" rel="noopener noreferrer">등록된 출처 확인</a></dd></div>}
  </>;
}
