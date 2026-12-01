import { Icon } from '../icons.jsx';

function Choices({ label, options, selected, onSelect }) {
  if (!options.length) return null;
  const primary = options.slice(0, 4);
  if (selected !== null && options.includes(selected) && !primary.includes(selected)) primary.push(selected);
  const remaining = options.filter(value => !primary.includes(value));
  const chip = value => <button type="button" key={value} aria-pressed={selected === value} onClick={() => onSelect(value)}>{value}</button>;
  return <div className="travel-filter-group" role="group" aria-label={`${label} 필터`}>
    <span className="travel-reader-chip-label">{label}</span>
    <div className="travel-reader-chips"><button type="button" aria-pressed={selected === null} onClick={() => onSelect(null)}>전체</button>{primary.map(chip)}</div>
    {remaining.length > 0 && <details className="travel-filter-more"><summary>분류 더 보기 ({remaining.length})</summary><div className="travel-reader-chips">{remaining.map(chip)}</div></details>}
  </div>;
}

export default function RecordFilters({ query, category, costType, status = null, categories, costTypes, filterField, schedule, total, count, onChange, onReset }) {
  const active = query.trim() || category !== null || costType !== null || status !== null;
  return <div className="travel-record-filters">
    <label className="travel-reader-filter"><span className="travel-icon" aria-hidden="true"><Icon name="search" size={18} /></span>
      <input type="search" aria-label={schedule ? '장소·활동 검색' : '제목 검색'} placeholder={schedule ? '장소·활동 검색' : '제목 검색'} value={query} onChange={event => onChange({ query: event.target.value })} /></label>
    <Choices label={filterField ?? '분류'} options={categories} selected={category} onSelect={category => onChange({ category })} />
    <Choices label="비용구분" options={costTypes} selected={costType} onSelect={costType => onChange({ costType })} />
    <div className="travel-filter-result"><p role="status" aria-live="polite">{active ? `검색 결과 ${count}건 / 전체 ${total}건` : `전체 ${total}건`}</p>
      {active && <button type="button" className="travel-link-button" onClick={onReset}>검색 조건 초기화</button>}</div>
    {active && <div className="travel-filter-applied" aria-label="적용된 검색 조건">
      {query.trim() && <button type="button" onClick={() => onChange({ query: '' })} aria-label={`검색어 ${query} 해제`}>검색: {query} ×</button>}
      {category !== null && <button type="button" onClick={() => onChange({ category: null })} aria-label={`${category} 분류 해제`}>{category} ×</button>}
      {costType !== null && <button type="button" onClick={() => onChange({ costType: null })} aria-label={`${costType} 비용구분 해제`}>{costType} ×</button>}
      {status !== null && <button type="button" onClick={() => onChange({ status: null })} aria-label={`${status} 상태 해제`}>상태: {status} ×</button>}
    </div>}
  </div>;
}
