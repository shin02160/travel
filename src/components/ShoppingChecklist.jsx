import { useCallback, useEffect, useRef, useState } from 'react';
import { PRIORITIES, priorityLabel } from '../checklistModel.js';
import { SHOPPING_FILTER, SHOPPING_TYPES, shoppingRows, shoppingGroups, shoppingSummary,
  shoppingDone, shoppingCancelled, shoppingDate } from '../shoppingModel.js';
import { formatRecordDateTime } from '../dateDisplay.js';
import ChecklistRow from './ChecklistRow.jsx';
import { Icon } from '../icons.jsx';
import './SmartChecklist.css';
import './ShoppingChecklist.css';

const errors = {
  shopping_conflict: '다른 곳에서 변경된 항목입니다. 최신 상태를 확인하고 다시 시도해 주세요.',
  shopping_save_failed: 'Notion에 저장하지 못했습니다. 콘텐츠 업데이트 권한과 연결 상태를 확인해 주세요.',
  shopping_property_unavailable: '원본 속성을 확인해 주세요. 이 항목은 현재 변경할 수 없습니다.',
  shopping_transition_not_allowed: '이 상태 전환은 Notion에서 변경해 주세요.',
  shopping_legacy_relation_review_required: '이전 체크리스트의 상하위 관계가 있는 항목입니다. 수령 관계를 확인한 후 Notion에서 완료를 변경해 주세요.',
};
const categoryIcons = { '캐릭터·굿즈': 'gift', 뷰티: 'sparkles', '식품·차': 'cookie', '커피·차·음료': 'coffee',
  '생활·잡화': 'shoppingBag', '의류·패션': 'shirt', '공연·팬용품': 'music', '온라인·배송': 'package' };
function CategoryIcon({ category, summary = false }) {
  return <span className={summary ? 'shopping-category-icon' : 'shopping-category-mark'} aria-hidden="true"><Icon name={categoryIcons[category] ?? 'fileText'} size={summary ? 20 : 17} /></span>;
}
async function responseData(response) {
  const data = await response.json();
  if (!response.ok) { const error = new Error(errors[data.error] ?? '쇼핑 정보를 저장하지 못했습니다. 다시 시도해 주세요.'); error.status = response.status; throw error; }
  return data;
}

function ShoppingPriority({ row, disabled, onSave }) {
  return <label>중요도<select aria-label={`${row.title} 중요도`} disabled={disabled || !row.version || !row.editable?.priority}
    value={row.fields.우선순위 ?? ''} onChange={event => onSave(row, 'priority', event.target.value || null)}>
    <option value="">미지정</option>{Object.entries(PRIORITIES).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
  </select></label>;
}

export default function ShoppingChecklist({ trip, rows, filter: saved, onFilter, selectedId, onSelect, collapsed, onCollapsed,
  collection, onCollection, now, zone, pending, onSavingChange, onPinRequired, onDataRefresh, renderBody, expenses, onOpenExpense }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const dialog = useRef(null), saving = useRef(false), previous = useRef(new Map());
  const configured = Array.isArray(rows);
  const items = rows ?? [];
  const filter = { ...SHOPPING_FILTER, ...saved };
  const summary = shoppingSummary(items);
  const allGroups = shoppingGroups(items);
  const groups = shoppingGroups(shoppingRows(items, filter, zone));
  const closed = collapsed ?? allGroups.slice(2).map(group => group.category);
  const selected = items.find(row => row.id === selectedId);
  const disabled = busy || pending;
  const filterCount = ['query', 'category', 'type', 'priority'].filter(key => filter[key]).length + Number(filter.status !== '미완료') + Number(filter.sort !== 'deadline');
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const update = () => setWide(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const save = useCallback(async (row, field, value) => {
    if (saving.current || pending) return;
    saving.current = true; setBusy(true); onSavingChange(true); setMessage('');
    const endpoint = `/api/trips/${encodeURIComponent(trip.id)}`;
    let failure;
    try {
      await fetch(`${endpoint}?section=shopping&itemId=${encodeURIComponent(row.id)}`, { method: 'PATCH', credentials: 'same-origin', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ field, value, version: row.version }) }).then(responseData);
    } catch (error) {
      failure = error.message;
      if (error.status === 401) { saving.current = false; setBusy(false); onSavingChange(false); onPinRequired(); return; }
    }
    try {
      const data = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store' }).then(responseData);
      onDataRefresh(data); setMessage(failure ?? '변경 사항을 저장했습니다.');
    } catch (error) {
      if (error.status === 401) onPinRequired();
      else setMessage(`${failure ?? '저장 요청을 전송했습니다.'} 최신 상태를 확인하지 못했습니다. 새로고침 후 확인해 주세요.`);
    } finally { saving.current = false; setBusy(false); onSavingChange(false); }
  }, [trip.id, pending, onSavingChange, onPinRequired, onDataRefresh]);
  const complete = useCallback(row => {
    if (shoppingCancelled(row)) return;
    const done = shoppingDone(row);
    if (!done) previous.current.set(row.id, row.fields.상태);
    const restore = previous.current.get(row.id);
    if (done && !restore && !window.confirm('이전 미완료 상태를 확인할 수 없습니다. 예정으로 되돌릴까요?')) return;
    save(row, 'status', done ? restore ?? '예정' : '완료');
  }, [save]);

  function detail(row) {
    return <div className="smart-checklist-detail shopping-detail" aria-label={`${row.title} 상세`}>
      <h3>{row.title}</h3>
      <ShoppingPriority row={row} disabled={disabled} onSave={save} />
      <p className="shopping-readonly">완료·해제와 중요도만 앱에서 변경합니다. 진행중·취소·분류·날짜는 Notion에서 변경해 주세요.</p>
      <dl>{['상태', '분류', '유형', '기한', '구매예정일', '단계', '매장', '구매방법', '위치', '추천품목'].filter(name => row.fields[name]).map(name =>
        <div key={name}><dt>{name}</dt><dd>{['기한', '구매예정일'].includes(name) ? formatRecordDateTime(row.fields[name], row, zone, name) : row.fields[name]}</dd></div>)}</dl>
      {row.fields.메모 && <p className="smart-checklist-note">{row.fields.메모}</p>}
      {shoppingCancelled(row) && <p>취소 항목은 진행률에서 제외됩니다. 재개는 Notion에서 상태를 변경해 주세요.</p>}
      {(!row.version || !row.editable?.status) && <p>갱신 정보 또는 상태 속성이 없어 완료 변경을 사용할 수 없습니다.</p>}
      {row.expenseIds?.length > 0 && <section><h4>관련 지출</h4>{expenses.filter(expense => row.expenseIds.includes(expense.id)).map(expense =>
        <button key={expense.id} type="button" onClick={() => onOpenExpense(expense)}>{expense.title}</button>)}</section>}
      <p className="shopping-readonly">쇼핑 완료만으로 지출이 등록되지는 않습니다.</p>
      {renderBody(row)}
    </div>;
  }
  function dateMeta(row) {
    const date = shoppingDate(row, now, zone);
    return { meta: <>{date.text.split(' ~ ').map((part, index) => <span className="smart-checklist-date" key={index}>{index > 0 && ' ~ '}{part}</span>)}{row.fields.유형 && ` · ${row.fields.유형}`}</>,
      right: date.due && <span className="smart-checklist-due" data-overdue={date.due.overdue}>{date.due.label}</span> };
  }
  function selectCategory(category) { onFilter({ category }); onCollapsed(closed.filter(name => name !== category)); }
  return <section className="travel-section smart-checklist shopping-checklist" aria-label="쇼핑 리스트">
    <header className="smart-checklist-heading"><h2>쇼핑 체크리스트</h2><button type="button" onClick={() => dialog.current.showModal()}>정렬·필터{filterCount ? ` (${filterCount})` : ''}</button></header>
    {!configured ? <p className="travel-empty">쇼핑 리스트가 아직 연결되지 않았습니다.</p> : <>
      <div className="smart-preparation shopping-progress" aria-label="쇼핑 진행률">
        <div><span>쇼핑 진행률</span><strong>{summary.percent === null ? '—' : `${summary.percent}%`}</strong></div>
        <progress aria-label="쇼핑 완료 진행률" value={summary.done} max={summary.total || 1} />
        <div><span>{summary.total ? `${summary.done} / ${summary.total}건 완료` : '집계 대상 없음'}</span><span>취소 {summary.cancelled}건 제외</span></div>
      </div>
      <p className="shopping-type-counts">{Object.entries(summary.types).filter(([, count]) => count).map(([type, count]) => `${type} ${count}건`).join(' · ') || '등록된 유형 없음'}</p>
      <div className="shopping-toolbar"><div className="smart-checklist-chips" aria-label="쇼핑 상태 필터">
        {['전체', '미완료', '완료', '취소'].map(status => <button key={status} type="button" aria-pressed={filter.status === status} onClick={() => onFilter({ status })}>{status}</button>)}
        <button type="button" aria-pressed={filter.priority === '필수'} onClick={() => onFilter({ priority: filter.priority === '필수' ? '' : '필수' })}>필수</button>
      </div><div className="shopping-view-switch" role="group" aria-label="쇼핑 표시 방식"><button type="button" aria-pressed={!collection} onClick={() => onCollection(false)}>목록</button><button type="button" aria-pressed={collection} onClick={() => onCollection(true)}>컬렉션</button></div></div>
      <p className="smart-checklist-caption">{groups.reduce((count, group) => count + group.rows.length, 0)} / {items.length}건 표시 · {filter.sort === 'deadline' ? '기한순' : '중요도순'} · 기한과 구매예정일은 별개입니다.</p>
      {collection && <ul className="shopping-category-summary" aria-label="쇼핑 카테고리 요약">{allGroups.map(group => <li key={group.category}>
        <button type="button" aria-label={`${group.category} ${group.rows.length}건 보기`} onClick={() => { selectCategory(group.category); onCollection(false); }}><CategoryIcon category={group.category} summary /><span className="shopping-category-copy"><strong>{group.category}</strong><small>{[...new Set(group.rows.map(row => row.fields.매장 || row.title))].slice(0, 4).join(', ')}</small></span><strong>{group.rows.length}건</strong></button>
      </li>)}<li className="shopping-category-total"><span>전체</span><strong>{items.length}건</strong></li></ul>}
      {message && <p role="status" className="smart-checklist-feedback">{message}</p>}{busy && <p role="status">저장 후 최신 상태를 확인하고 있습니다.</p>}
      <div className="smart-checklist-workspace"><div>
        {!groups.length && <div className="travel-empty"><p>{items.length ? '조건에 맞는 쇼핑 항목이 없습니다.' : '등록된 쇼핑 항목이 없습니다.'}</p><button type="button" onClick={() => onFilter(SHOPPING_FILTER)}>필터 초기화</button></div>}
        {groups.map(group => {
          const total = allGroups.find(entry => entry.category === group.category), open = !closed.includes(group.category);
          return <section className="shopping-category-group" key={group.category} aria-label={`${group.category} 쇼핑`}>
            <h3><button type="button" className="shopping-category-toggle" aria-expanded={open} onClick={() => onCollapsed(open ? [...closed, group.category] : closed.filter(name => name !== group.category))}>
              <span className="shopping-category-name"><CategoryIcon category={group.category} /><strong>{group.category}</strong></span><span>{total.total ? `${total.done}/${total.total}` : '—'} <span aria-hidden="true">{open ? '⌃' : '⌄'}</span></span></button></h3>
            {open && <ul className="smart-checklist-list">{group.rows.map(row => {
              const date = dateMeta(row);
              return <ChecklistRow key={row.id} row={row} done={shoppingDone(row)} state={row.fields.상태 || '미지정'} priority={priorityLabel(row)}
                disabled={disabled || !row.version || !row.editable?.status || !['예정', '진행중', '완료'].includes(row.fields.상태)} selected={selectedId === row.id}
                onComplete={() => complete(row)} onSelect={() => onSelect(selectedId === row.id ? null : row.id)} meta={date.meta} metaRight={date.right}>
                {!wide && selectedId === row.id && detail(row)}
              </ChecklistRow>;
            })}</ul>}
          </section>;
        })}
      </div>{wide && <aside>{selected ? detail(selected) : <p className="smart-checklist-placeholder">품목을 선택하면 메모·구매 정보와 중요도를 확인할 수 있습니다.</p>}</aside>}</div>
    </>}
    <dialog ref={dialog} className="smart-checklist-filters shopping-filters" aria-labelledby="shopping-filter-title">
      <header><h3 id="shopping-filter-title">쇼핑 정렬·필터</h3><button type="button" onClick={() => dialog.current.close()}>닫기</button></header>
      <label>검색<input value={filter.query} onChange={event => onFilter({ query: event.target.value })} /></label>
      {[
        ['category', '카테고리', ['', ...new Set([...allGroups.map(group => group.category), filter.category].filter(Boolean))]], ['type', '유형', ['', ...SHOPPING_TYPES, '미지정']],
        ['priority', '중요도', ['', ...Object.values(PRIORITIES), '미지정']], ['status', '상태', ['전체', '미완료', '예정', '진행중', '완료', '취소']],
      ].map(([key, label, values]) => <label key={key}>{label}<select value={filter[key]} onChange={event => key === 'category' ? selectCategory(event.target.value) : onFilter({ [key]: event.target.value })}>
        {values.map(value => <option key={value} value={value}>{value || '전체'}</option>)}</select></label>)}
      <label>정렬<select value={filter.sort} onChange={event => onFilter({ sort: event.target.value })}><option value="deadline">기한순</option><option value="priority">중요도순</option></select></label>
      <footer><button type="button" onClick={() => onFilter(SHOPPING_FILTER)}>초기화</button><button type="button" onClick={() => dialog.current.close()}>결과 보기</button></footer>
    </dialog>
  </section>;
}
