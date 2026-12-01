import { useEffect, useId, useState } from 'react';
import { Icon } from '../icons.jsx';

export default function CollapsibleFilters({ children, summary, count, total }) {
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches);
  const bodyId = useId();
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const change = event => setOpen(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return <div className="journey-filter-panel">
    <div className="journey-filter-panel-heading"><button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(value => !value)}>
      <Icon name="search" size={16} />검색·필터<Icon name="chevronDown" size={16} /></button>
      <p role="status" aria-live="polite">{summary ? `${count}/${total}건` : `전체 ${total}건`}</p></div>
    {summary && <p className="journey-filter-scope" aria-label="현재 적용 조건">{summary}</p>}
    <div id={bodyId} hidden={!open}>{children}</div>
  </div>;
}
