import { useId } from 'react';
import { Icon } from '../icons.jsx';
import { recordPresentation } from '../recordPresentation.js';
import StatusChips from './StatusChips.jsx';

export default function RecordCard({ row, tab, icon, statusFields = [], open, onToggle, fieldsComponent: Fields, renderDetails, summaryContent, tripZone, children }) {
  const bodyId = useId();
  const { expandable, summary, details } = recordPresentation(tab, row.fields, statusFields);
  const statuses = Object.fromEntries(statusFields.map(field => [field, typeof row.fields[field] === 'boolean'
    ? row.fields[field] ? '정산 완료' : '미정산' : row.fields[field]]));
  const hasRemoteBody = ['bookings', 'checklist', 'shopping'].includes(tab);
  return <li id={`record-${row.id}`} tabIndex={-1} data-record-kind={tab} className={`travel-reader-card travel-record${expandable ? ' travel-record-expandable' : ''}`}>
    <div className="travel-item-heading">
      <h3>{expandable ? <button className="travel-item-toggle" type="button" aria-expanded={open} aria-controls={bodyId}
        aria-label={`${row.title} 상세 ${open ? '접기' : '보기'}`} onClick={onToggle}>
        <span className="travel-icon" aria-hidden="true"><Icon name={icon} size={18} /></span><span>{row.title}</span>
        <span className="travel-icon" aria-hidden="true"><Icon name="chevronDown" size={16} /></span>
      </button> : <><span className="travel-icon" aria-hidden="true"><Icon name={icon} size={18} /></span><span>{row.title}</span></>}</h3>
      <StatusChips statuses={statuses} />
    </div>
    {summaryContent ?? (Object.keys(summary).length > 0 && <Fields fields={summary} row={row} tripZone={tripZone} />)}
    {children}
    {expandable && <div id={bodyId} className="travel-item-body" hidden={!open}>
      {open && <>
        {Object.keys(details).length > 0 && <Fields fields={details} row={row} tripZone={tripZone} />}
        {hasRemoteBody && renderDetails(row)}
      </>}
    </div>}
  </li>;
}
