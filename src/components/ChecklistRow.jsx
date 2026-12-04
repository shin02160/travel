export default function ChecklistRow({ row, done, state, priority, disabled, selected, onComplete, onSelect, meta, metaRight, children }) {
  const cancelled = state === '취소';
  return <li data-done={done} data-cancelled={cancelled}>
    <div className="smart-checklist-row">
      <label className="smart-checklist-check"><input type="checkbox" checked={done}
        ref={element => { if (element) element.indeterminate = !done && state === '진행중'; }}
        aria-label={`${row.title} ${cancelled ? '취소 제외' : '완료'}`} disabled={disabled || cancelled} onChange={onComplete} /></label>
      <button id={`record-${row.id}`} className="smart-checklist-title" type="button" aria-expanded={selected} onClick={onSelect}>
        <span className="smart-checklist-row-top"><span className="smart-checklist-priority" data-priority={row.fields.우선순위 ?? ''}>{priority}</span><span>{cancelled ? '취소 · 집계 제외' : state}</span></span>
        <strong>{row.title}</strong><span className="smart-checklist-meta"><span>{meta}</span><span>{metaRight}<span aria-hidden="true">{selected ? '⌃' : '⌄'}</span></span></span>
      </button>
    </div>{children}
  </li>;
}
