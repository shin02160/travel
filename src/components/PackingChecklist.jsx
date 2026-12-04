import { useCallback, useEffect, useRef, useState } from 'react';
import { checklistProcedureProgress } from '../checklistTiming.js';
import './PackingChecklist.css';

const messages = {
  packing_not_found: '이 여행에 간편 체크리스트 페이지가 없습니다.',
  packing_item_not_found: '항목이 삭제되었거나 이 여행에 속하지 않습니다. 최신 내용을 확인해 주세요.',
  packing_conflict: '다른 곳에서 변경된 항목입니다. 최신 상태를 확인한 후 다시 체크해 주세요.',
  packing_save_failed: 'Notion에 저장하지 못했습니다. 통합의 콘텐츠 업데이트 권한과 연결 상태를 확인해 주세요.',
  trip_pin_required: '여행 비밀번호 인증이 만료되었습니다.',
};
async function responseData(response) {
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(messages[data.error] ?? '간편 체크리스트를 불러오지 못했습니다. 다시 시도해 주세요.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function PackingBlocks({ blocks, disabled, onToggle }) {
  return blocks.map(block => <div className={`packing-block packing-block-${block.type}`} key={block.id}>
    {block.type === 'to_do' ? <label className="packing-check" data-checked={block.checked}>
      <span className="packing-check-target"><input type="checkbox" checked={block.checked} disabled={disabled || !block.version}
        aria-label={block.text || '제목 없는 준비물'} onChange={() => onToggle(block)} /></span>
      <span>{block.text || '제목 없는 준비물'}</span>
    </label> : block.type === 'divider' ? <hr /> : block.type.startsWith('heading_') ? <h3>{block.text}</h3> : <p>{block.text}</p>}
    {block.children?.length > 0 && <div className="packing-children"><PackingBlocks blocks={block.children} disabled={disabled} onToggle={onToggle} /></div>}
  </div>);
}

export default function PackingChecklist({ tripId, pending, onSavingChange, onPinRequired }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const saving = useRef(false);
  const endpoint = `/api/trips/${encodeURIComponent(tripId)}?section=packing`;
  const read = useCallback(signal => fetch(endpoint, { credentials: 'same-origin', cache: 'no-store', signal }).then(responseData), [endpoint]);
  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    read(controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ data });
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error.status === 401) onPinRequired();
      else setResult({ error: error.message });
    });
    return () => controller.abort();
  }, [read, attempt, onPinRequired, pending]);

  const toggle = useCallback(async block => {
    if (saving.current || pending) return;
    saving.current = true; setBusy(true); onSavingChange(true); setMessage('');
    let failure;
    try {
      await fetch(endpoint, { method: 'PATCH', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blockId: block.id, checked: !block.checked, version: block.version }),
      }).then(responseData);
    } catch (error) {
      failure = error.message;
      if (error.status === 401) {
        saving.current = false; setBusy(false); onSavingChange(false); onPinRequired(); return;
      }
    }
    try {
      const data = await read();
      setResult({ data });
      setMessage(failure ?? '체크 상태를 저장했습니다.');
    } catch (error) {
      if (error.status === 401) onPinRequired();
      else setMessage(`${failure ?? '저장 요청을 전송했습니다.'} 최신 상태를 확인하지 못했습니다. 다시 불러온 후 확인해 주세요.`);
    } finally { saving.current = false; setBusy(false); onSavingChange(false); }
  }, [endpoint, read, pending, onSavingChange, onPinRequired]);
  const progress = result?.data ? checklistProcedureProgress(result.data.blocks) : null;
  return <section className="travel-section packing-checklist" aria-label="간편 체크리스트">
    <header className="travel-section-heading"><h2>간편 체크리스트</h2></header>
    <p className="travel-packing-note">체크·해제하면 Notion의 간편 체크리스트에 저장됩니다.</p>
    {!result && <p role="status">준비물을 불러오는 중입니다.</p>}
    {result?.error && <p role="alert">{result.error}</p>}
    {result?.data && <>
      <div className="packing-progress"><span>{progress.done} / {progress.total}개 완료</span><strong>{progress.total ? `${Math.round(progress.done / progress.total * 100)}%` : '—'}</strong>
        <progress aria-label="간편 체크리스트 진행률" value={progress.done} max={progress.total || 1} /></div>
      <div className="travel-reader-card packing-body"><PackingBlocks blocks={result.data.blocks} disabled={busy || pending} onToggle={toggle} />
        {!result.data.blocks.length && <p>등록된 준비물이 없습니다.</p>}
      </div>
      {progress.items.some(block => !block.version) && <p>갱신 정보가 없는 항목은 체크를 변경할 수 없습니다. 다시 불러온 후 확인해 주세요.</p>}
      {result.data.partial && <p>일부 원본 내용은 이 화면에서 표시하지 못했습니다. 진행률은 표시된 체크 항목 기준이며, 이 항목들만 변경할 수 있습니다.</p>}
    </>}
    {busy && <p role="status">저장 후 최신 상태를 확인하고 있습니다.</p>}
    {message && <p role="status" className="packing-feedback">{message}</p>}
    <button type="button" className="travel-secondary" disabled={busy || pending} onClick={() => { setResult(null); setMessage(''); setAttempt(value => value + 1); }}>다시 불러오기</button>
  </section>;
}
