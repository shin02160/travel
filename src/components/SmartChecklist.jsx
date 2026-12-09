import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CHECKLIST_FILTERS, MANAGEMENT, PRIORITIES, checklistDone, checklistState, completionField,
  priorityLabel, management, checklistHierarchy, checklistRows, checklistSummary, checklistCandidate, normalizeChecklistFilters } from '../checklistModel.js';
import './SmartChecklist.css';
import { checklistDue } from '../checklistTiming.js';
import { smartChecklistGroups } from '../checklistSmart.js';
import { formatRecordDateTime } from '../dateDisplay.js';
import ChecklistRow from './ChecklistRow.jsx';

const errors = {
  checklist_conflict: '다른 곳에서 변경된 항목입니다. 최신 내용을 확인하고 다시 시도해 주세요.',
  checklist_parent_confirmation_required: '상품 수령과 최종 수령 절차를 Notion에서 확인한 후 상위 항목을 완료해 주세요.',
  checklist_parent_review_required: '상위 항목이 완료되어 있습니다. Notion에서 상위 항목을 재검토한 후 해제해 주세요.',
  trip_pin_required: '여행 비밀번호 인증이 만료되었습니다. 새로고침하여 다시 인증해 주세요.',
  checklist_timezone_required: '여행의 도시·현지 시간대를 설정한 후 완료 처리해 주세요.',
  checklist_completion_date_unavailable: 'Notion 완료일 속성을 확인해 주세요. 현재는 완료 상태를 저장할 수 없습니다.',
  checklist_relation_review_required: '상하위 관계를 확인해 주세요. 원본은 변경하지 않았습니다.',
};
const path = id => `/api/trips/${encodeURIComponent(id)}`;
async function readResponse(response) {
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(errors[body.error] ?? '저장하지 못했습니다. 최신 상태를 확인한 후 다시 시도해 주세요.');
    error.status = response.status;
    throw error;
  }
  return body;
}

export function PreparationProgress({ rows }) {
  const summary = checklistSummary(rows);
  return <div className="smart-preparation" aria-label="여행 준비 현황">
    <div><span>여행 준비 현황</span><strong>{summary.percent === null ? '—' : `${summary.percent}%`}</strong></div>
    {summary.percent === null ? <p>집계 대상 없음</p> : <>
      <progress max="100" value={summary.percent} aria-label="여행 준비 진행률" />
      <div><span>{summary.done} / {summary.total}개 완료</span><span>필수 미완료 {summary.required}건</span></div>
    </>}
    <p className="smart-preparation-scope">최상위 실행·택배 항목 기준 · 추천 후보는 준비율에서 제외</p>
  </div>;
}

function PriorityEditor({ row, busy, onSave }) {
  return <label>중요도 <select aria-label={`${row.title} 중요도`} value={row.fields.우선순위 ?? ''}
    disabled={busy || !row.version || !row.editable?.priority} onChange={event => onSave(row, 'priority', event.target.value || null)}>
    <option value="">미지정</option>{Object.entries(PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
  </select></label>;
}

export default function SmartChecklist({ tripId, trip, rows: sourceRows, filter: saved, onFilter, selectedId, onSelect, opened = [], onToggle, renderBody, onSavingChange, onDataRefresh, now, zone, pending, onPinRequired, bookings, onOpenBooking }) {
  const rows = sourceRows;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1280px)').matches);
  const saving = useRef(false);
  const previousStates = useRef(new Map());
  const dialog = useRef(null);
  const filter = normalizeChecklistFilters(saved, rows);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1280px)');
    const change = () => setWide(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  const hierarchy = checklistHierarchy(rows);
  const entries = rows.filter(row => hierarchy.roots.includes(row) || checklistCandidate(row));
  const visible = checklistRows(entries, filter, { zone });
  const candidates = visible.filter(checklistCandidate);
  const tasks = visible.filter(row => !checklistCandidate(row));
  const candidateOnly = candidates.length > 0 && tasks.length === 0;
  const selected = rows.find(row => row.id === selectedId);
  const completed = filter.state === '미완료' ? checklistRows(hierarchy.roots, { ...filter, state: '완료' }, { zone }).filter(row => !checklistCandidate(row)) : [];
  const groups = smartChecklistGroups(tasks.filter(row => management(row) !== '미분류'), trip, now, zone);
  const active = [filter.managementCategory !== '전체' && `관리 구분: ${filter.managementCategory}`, filter.state !== '전체' && `상태: ${filter.state}`,
    filter.query.trim() && `검색: ${filter.query.trim()}`, ...['priority', 'phase', 'category'].filter(key => filter[key]).map(key => `${{ priority: '중요도', phase: '단계', category: '분류' }[key]}: ${filter[key]}`)].filter(Boolean);
  const activeCount = active.length;

  const save = useCallback(async (row, field, value) => {
    if (saving.current || pending) return;
    saving.current = true; setBusy(true); onSavingChange(true); setMessage('');
    let failure;
    try {
      await fetch(`${path(tripId)}?section=checklist&itemId=${encodeURIComponent(row.id)}`, {
        method: 'PATCH', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field, value, version: row.version }),
      }).then(readResponse);
    } catch (error) {
      failure = error.message;
      if (error.status === 401) {
        saving.current = false; setBusy(false); onSavingChange(false); onPinRequired(); return;
      }
    }
    // A timed out write may have reached Notion. Always re-read rather than
    // pretending the old value is still authoritative or retrying the write.
    try {
      const data = await fetch(path(tripId), { credentials: 'same-origin', cache: 'no-store' }).then(readResponse);
      onDataRefresh(data);
      setMessage(failure ?? '변경 사항을 저장했습니다.');
    } catch {
      setMessage(`${failure ?? '저장 요청을 전송했습니다.'} 최신 상태를 불러오지 못했습니다. 새로고침 후 확인해 주세요.`);
    } finally { saving.current = false; setBusy(false); onSavingChange(false); }
  }, [tripId, onSavingChange, onDataRefresh, pending, onPinRequired]);
  function complete(row) {
    const field = completionField(row);
    const done = checklistDone(row);
    if (!done) previousStates.current.set(row.id, row.fields.상태 === '진행중' ? '진행중' : '예정');
    save(row, field, field === 'packed' ? !done : done ? previousStates.current.get(row.id) ?? '예정' : '완료');
  }
  function checkbox(row) {
    const done = checklistDone(row);
    return <input type="checkbox" checked={done} ref={element => { if (element) element.indeterminate = !done && checklistState(row) === '진행중'; }}
      aria-label={`${row.title} 완료`} disabled={busy || pending || !row.version || !row.editable?.[completionField(row)]}
      onChange={() => complete(row)} />;
  }
  function detail(row) {
    const children = hierarchy.children(row.id);
    const candidate = checklistCandidate(row);
    return <div className="smart-checklist-detail" aria-label={`${row.title} 상세`}>
      <h3>{row.title}</h3>
      {row.parentIds?.length === 1 && <button type="button" onClick={() => onSelect(row.parentIds[0])}>상위 항목으로 돌아가기</button>}
      {!candidate && <PriorityEditor row={row} busy={busy || pending} onSave={save} />}
      {checklistDone(row) && <p>완료일 {row.fields.완료일 || '미확인'}</p>}
      {!candidate && (!row.version || !row.editable?.[completionField(row)]) && <p>원본 속성을 확인해 주세요. 현재 이 항목의 완료 변경은 사용할 수 없습니다.</p>}
      <dl>{['기한', '단계', '분류', '관리 구분', '매장', '위치', '구매방법', '구매예정일', '추천품목'].filter(name => row.fields[name]).map(name => <div key={name}><dt>{name}</dt><dd>{['기한', '구매예정일'].includes(name) ? formatRecordDateTime(row.fields[name], row, zone, name) : row.fields[name]}</dd></div>)}</dl>
      {row.fields.메모 && <p className="smart-checklist-note">{row.fields.메모}</p>}
      {row.bookingIds?.length > 0 && <section><h4>관련 예약</h4>{bookings.filter(booking => row.bookingIds.includes(booking.id)).map(booking => <button type="button" key={booking.id} onClick={() => onOpenBooking(booking)}>{booking.title}</button>)}</section>}
      {hierarchy.warnings.has(row.id) && <p role="status">상하위 관계를 확인해 주세요. 항목을 목록에 유지합니다.</p>}
      {children.length > 0 && <section><h4>{management(row) === '택배·수령' ? '상품 수령' : '하위 항목'} {children.filter(checklistDone).length}/{children.length}</h4>
        <ul className="smart-checklist-children">{children.map(child => <li key={child.id}>{!candidate && !checklistCandidate(child) && <label>{checkbox(child)}</label>}<div><strong>{child.title}</strong>
          <p>{child.fields.메모}</p><button type="button" onClick={() => onSelect(child.id)}>상품 상세 보기</button></div></li>)}</ul>
        <p>상위 항목의 최종 완료는 수령 절차를 확인한 후 Notion에서 변경해 주세요.</p>
      </section>}
      {renderBody(row, candidate)}
    </div>;
  }
  function dueBadge(row) {
    const due = checklistDue(row, now, zone);
    return due && <span className="smart-checklist-due" data-overdue={due.overdue}>{due.label}</span>;
  }
  function candidateList(entries) {
    return <ul className="smart-checklist-list smart-candidates">{entries.map(row => {
      const open = opened.includes(`checklist:${row.id}`);
      return <li key={row.id} id={`record-${row.id}`}>
        <button type="button" className="smart-candidate-title" aria-expanded={open} aria-controls={`candidate-${row.id}`}
          onClick={() => onToggle(`checklist:${row.id}`)}>
          <span className="smart-checklist-row-top"><span>{management(row)} · 방문 후보</span><span>{row.fields.상태 || '미지정'}</span></span>
          <strong>{row.title}</strong><span className="smart-checklist-note">{row.fields.메모 || '원본에 등록된 방문 후보입니다.'}</span>
          <span className="smart-candidate-action">{open ? '추천 상세 접기' : '추천 상세 보기'}</span>
        </button>
        <div id={`candidate-${row.id}`} hidden={!open}>{open && detail(row)}</div>
      </li>;
    })}</ul>;
  }
  function list(entries) {
    return <ul className="smart-checklist-list">{entries.map(row => <ChecklistRow key={row.id} row={row} done={checklistDone(row)} state={checklistState(row)} priority={priorityLabel(row)}
      disabled={busy || pending || !row.version || !row.editable?.[completionField(row)]} selected={selectedId === row.id}
      onComplete={() => complete(row)} onSelect={() => onSelect(selectedId === row.id ? null : row.id)} metaRight={dueBadge(row)}
      meta={<>{formatRecordDateTime(row.fields.기한, row, zone, '기한').split(' ~ ').map((date, index) => <span className="smart-checklist-date" key={index}>{index > 0 && ' ~ '}{date}</span>)}{row.fields.기한 && row.fields.분류 && ' · '}{row.fields.분류}{management(row) === '미분류' && ' · 미분류'}</>}>
      {!wide && selectedId === row.id && detail(row)}
    </ChecklistRow>)}</ul>;
  }
  return <section className="travel-section smart-checklist" aria-label="체크리스트">
    <PreparationProgress rows={rows} />
    <header className="smart-checklist-heading"><h2>체크리스트</h2><button type="button" onClick={() => dialog.current.showModal()}>정렬·필터{activeCount ? ` (${activeCount})` : ''}</button></header>
    <div className="smart-checklist-chips smart-management" role="group" aria-label="관리 구분 필터">
      {['전체', ...MANAGEMENT, '미분류'].map(value => <button type="button" key={value} aria-pressed={filter.managementCategory === value}
        onClick={() => onFilter({ managementCategory: value })}>{value}</button>)}
    </div>
    <div className="smart-checklist-search"><label>제목·속성 검색<input type="search" value={filter.query} onChange={event => onFilter({ query: event.target.value })} /></label>
      <button type="button" onClick={() => onFilter(DEFAULT_CHECKLIST_FILTERS)}>필터 초기화</button></div>
    {active.length > 0 && <p className="smart-checklist-caption" role="status">적용 조건 · {active.join(' · ')}</p>}
    <div className="smart-checklist-chips" aria-label="체크리스트 빠른 필터">
      {['미완료', '전체', '완료'].map(state => <button type="button" key={state} aria-pressed={filter.state === state} onClick={() => onFilter({ state })}>{state}</button>)}
      <button type="button" aria-pressed={filter.priority === '필수'} onClick={() => onFilter({ priority: filter.priority === '필수' ? '' : '필수' })}>필수</button>
    </div>
    <p className="smart-checklist-caption">{visible.length}건 · {filter.sort === 'priority' ? '중요도순' : '기한순'} · {candidateOnly ? '추천 후보는 읽기 전용입니다.' : '허용된 항목의 변경 사항은 Notion에 저장됩니다.'}</p>
    {message && <p role="status" className="smart-checklist-feedback">{message}</p>}
    {busy && <p role="status">저장 후 최신 내용을 확인하고 있습니다.</p>}
    <div className="smart-checklist-workspace" data-candidates-only={candidateOnly}><div>
      {visible.length === 0 && <div className="travel-empty"><p>조건에 맞는 항목이 없습니다.</p><button type="button" onClick={() => onFilter(DEFAULT_CHECKLIST_FILTERS)}>필터 초기화</button></div>}
      {groups.map(group => <section className="smart-checklist-group" key={group.id}><h3>{group.label}</h3>{list(group.rows)}</section>)}
      {candidates.length > 0 && <section className="smart-checklist-group" aria-label="추천 후보"><h3>방문·추천 후보 {candidates.length}개 기록</h3><p className="smart-checklist-caption">필수 준비와 별개인 방문 후보입니다. 원래 상태와 방문 기록을 유지합니다.</p>{candidateList(candidates)}</section>}
      {tasks.some(row => management(row) === '미분류') && <section><h3>미분류</h3><p>미분류 {hierarchy.roots.filter(row => management(row) === '미분류').length}건 · 준비율 집계 제외</p>{list(tasks.filter(row => management(row) === '미분류'))}</section>}
      {completed.length > 0 && <details className="smart-checklist-completed"><summary>완료 {completed.length}건 펼치기</summary>{list(completed)}</details>}
      {!wide && selected && !checklistCandidate(selected) && !hierarchy.roots.some(row => row.id === selected.id) && detail(selected)}
    </div>{wide && !candidateOnly && <aside>{selected && !checklistCandidate(selected) ? detail(selected) : <p className="smart-checklist-placeholder">항목을 선택하면 세부 내용과 중요도를 확인할 수 있습니다. 추천 후보는 카드에서 펼쳐 봅니다.</p>}</aside>}</div>
    <dialog ref={dialog} className="smart-checklist-filters" aria-labelledby="checklist-filter-title">
      <header><h3 id="checklist-filter-title">정렬·필터</h3><button type="button" onClick={() => dialog.current.close()}>닫기</button></header>
      <label>검색<input value={filter.query} onChange={event => onFilter({ query: event.target.value })} /></label>
      {[
        ['managementCategory', '관리 구분', ['전체', ...MANAGEMENT, '미분류']],
        ['state', '상태', ['미완료', '전체', '예정', '진행중', '완료']],
        ['priority', '중요도', ['', ...Object.values(PRIORITIES), '미지정']],
        ['phase', '단계', ['', ...new Set(rows.map(row => row.fields.단계).filter(Boolean))]],
        ['category', '분류', ['', ...new Set(rows.map(row => row.fields.분류).filter(Boolean))]],
      ].map(([key, title, values]) => <label key={key}>{title}<select value={filter[key]} onChange={event => onFilter({ [key]: event.target.value })}>
        {values.map(value => <option key={value} value={value}>{value === '기본' ? '실행·택배 (미분류 포함)' : value || '전체'}</option>)}</select></label>)}
      <label>정렬<select value={filter.sort} onChange={event => onFilter({ sort: event.target.value })}><option value="priority">중요도순</option><option value="deadline">기한순</option></select></label>
      <footer><button type="button" onClick={() => onFilter(DEFAULT_CHECKLIST_FILTERS)}>초기화</button><button type="button" onClick={() => dialog.current.close()}>결과 보기 ({visible.length})</button></footer>
    </dialog>
  </section>;
}
