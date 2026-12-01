export default function EssentialsControls({ rows, status, onChange, collection, onCollectionChange }) {
  const statuses = [...new Set(rows.map(row => row.fields.상태).filter(value => typeof value === 'string' && value.trim() && value !== '미완료'))];
  return <div className="journey-essentials-controls">
    <div className="travel-reader-chips" role="group" aria-label="준비 상태 필터">
      {[null, '미완료', ...statuses].map(value => <button key={value ?? 'all'} type="button" aria-pressed={status === value} onClick={() => onChange({ status: value })}>{value ?? '모든 상태'}</button>)}
    </div>
    <div className="journey-essentials-options"><p>진행중 → 예정 → 완료 · 진행중·예정은 기한이 빠른 순</p>
      {onCollectionChange && <div role="group" aria-label="쇼핑 표시 방식"><button type="button" aria-pressed={!collection} onClick={() => onCollectionChange(false)}>목록</button><button type="button" aria-pressed={collection} onClick={() => onCollectionChange(true)}>컬렉션</button></div>}
    </div>
    <p className="journey-readonly-note">상태 변경은 Notion에서 반영됩니다.</p>
  </div>;
}
