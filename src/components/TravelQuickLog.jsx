import { useCallback, useEffect, useRef, useState } from 'react';
import { LOG_TYPES, LOG_MIMES, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS, newCapture, validateCapture, mealSessions, captureLabel, selectActiveTrip, dailyReview, localLogTime, resolveLogWallTime, canonicalCapture } from '../quickLogModel.js';
import { unlockLogVault, vaultOwners, exportLogBackup, restoreLogBackup } from '../quickLogVault.js';
import { logRequest, logJSON, syncLogVault } from '../quickLogTransport.js';
import { Icon } from '../icons.jsx';
import QuickLogOriginals from './QuickLogOriginals.jsx';
import QuickLogFinancialReview from './QuickLogFinancialReview.jsx';
import { FINANCIAL_KINDS } from '../quickLogFinancial.js';
import './TravelQuickLog.css';

const transportLabels = { local_pending: '기기에 저장됨 · 전송 대기', uploading: '전송 중', server_saved: '서버 Inbox 수신', retryable_error: '전송 확인 필요', blocked_auth: '소유자 로그인 필요' };
const filters = ['전체', '확인 필요', '전송 대기', '실패', '반영 완료', '보류'];
const matchFilter = (row, filter) => filter === '전체' || filter === '확인 필요' && row.reviewState === 'needs_review' || filter === '전송 대기' && ['local_pending', 'blocked_auth'].includes(row.transportState) || filter === '실패' && ['retryable_error'].includes(row.transportState) || filter === '반영 완료' && row.applyState === 'applied' || filter === '보류' && row.reviewState === 'deferred';
const defaultApi = logRequest;
export default function TravelQuickLog({ initialTripId = null, mode = 'quicklog', onModeChange, onExit, request = defaultApi }) {
  const [session, setSession] = useState(null), [owners, setOwners] = useState([]), [vault, setVault] = useState(null);
  const [rows, setRows] = useState([]), [serverRows, setServerRows] = useState([]), [trips, setTrips] = useState([]), [tripId, setTripId] = useState(initialTripId || '');
  const [password, setPassword] = useState(''), [passphrase, setPassphrase] = useState(''), [ownerChoice, setOwnerChoice] = useState('');
  const [message, setMessage] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false), [online, setOnline] = useState(navigator.onLine);
  const [localBusy, setLocalBusy] = useState(false);
  const [memo, setMemo] = useState(''), [place, setPlace] = useState(''), [past, setPast] = useState(false), [pastDate, setPastDate] = useState('');
  const [filter, setFilter] = useState('전체'), [selected, setSelected] = useState(null), [editText, setEditText] = useState('');
  const [mealChoice, setMealChoice] = useState(false), [locationConsent, setLocationConsent] = useState(false), [plan, setPlan] = useState(null), [targets, setTargets] = useState([]);
  const [devices, setDevices] = useState([]), [deviceToken, setDeviceToken] = useState('');
  const [fieldDraft, setFieldDraft] = useState({});
  const [timeDraft, setTimeDraft] = useState({ day: '', wall: '', zone: '', dateOnly: false }), [placeDraft, setPlaceDraft] = useState(''), [tripDraft, setTripDraft] = useState('');
  const saving = useRef(false), syncing = useRef(false), clicks = useRef({}), picker = useRef(null), importPicker = useRef(null), backupPicker = useRef(null), captureMoment = useRef(null), alive = useRef(true), listScroll = useRef(0), listRef = useRef(null);
  const activeVault = useRef(null);
  const selectedTrip = trips.find(t => t.id === tripId);
  const completedTrip = ['완료', '종료', '취소'].includes(selectedTrip?.fields?.상태);
  const currentRows = rows.filter(row => row.tripId === (tripId || null));
  const openMeals = mealSessions(rows, tripId || null).filter(g => g.open);
  const combined = [...rows, ...serverRows.filter(s => !rows.some(r => r.captureId === s.captureId))].filter(r => !tripId || r.tripId === tripId).sort((a, b) => b.capturedAtUtc.localeCompare(a.capturedAtUtc));
  const visible = combined.filter(row => matchFilter(row, filter));
  const detail = combined.find(row => row.captureId === selected);

  const refreshLocal = useCallback(async () => { if (vault) { const data = await vault.list(); if (alive.current && activeVault.current === vault) setRows(data); } }, [vault]);
  const refreshServer = useCallback(async () => {
    await Promise.resolve();
    if (!session || !navigator.onLine) return;
    try {
      let cursor = '', all = [], seen = new Set();
      do {
        const page = await request(`inbox${cursor ? `?cursor=${cursor}` : ''}`); all.push(...page.items); cursor = page.nextCursor;
        if (cursor && seen.has(cursor)) throw Error('목록을 끝까지 읽지 못했습니다.'); seen.add(cursor);
      } while (cursor);
      if (alive.current && activeVault.current?.ownerId === session.ownerId) setServerRows(all);
    } catch (e) { if (alive.current) setError(e.message); }
  }, [session, request]);
  const sync = useCallback(async (manual = false) => {
    await Promise.resolve();
    if (!vault || !session || !navigator.onLine || syncing.current) return;
    syncing.current = true; setBusy(true);
    try {
      if (manual) for (const row of await vault.list()) { row.nextRetryAt = 0; await vault.save(row); }
      await syncLogVault(vault, { request, onChange: refreshLocal, onAuthRequired: () => setSession(null) }); await refreshLocal(); await refreshServer();
    } catch (e) { setError(e.message); } finally { syncing.current = false; setBusy(false); }
  }, [vault, session, request, refreshLocal, refreshServer]);
  useEffect(() => { alive.current = true; vaultOwners().then(setOwners).catch(() => setError('기기 저장소를 사용할 수 없습니다. 기록을 저장하지 않았습니다.'));
    request('session').then(setSession).catch(() => {}); return () => { alive.current = false; }; }, [request]);
  useEffect(() => { refreshLocal().catch(e => setError(e.message)); }, [refreshLocal]);
  useEffect(() => {
    if (!session) return;
    fetch('/api/trips', { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json()).then(data => {
      const allowed = (data.trips || []).filter(t => session.trips.includes(t.id)); setTrips(allowed);
      setTripId(previous => allowed.some(t => t.id === previous) ? previous : selectActiveTrip(allowed) || '');
    }).catch(() => setMessage('여행 목록을 읽지 못했습니다. 미분류로 수집할 수 있습니다.'));
  }, [session]);
  useEffect(() => {
    const connected = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync(); };
    window.addEventListener('online', connected); window.addEventListener('offline', connected); window.addEventListener('focus', connected);
    const lock = () => { if (document.hidden) { activeVault.current = null; setVault(null); setRows([]); setServerRows([]); setDeviceToken(''); } };
    document.addEventListener('visibilitychange', lock);
    return () => { window.removeEventListener('online', connected); window.removeEventListener('offline', connected); window.removeEventListener('focus', connected); document.removeEventListener('visibilitychange', lock); };
  }, [sync]);
  useEffect(() => { const id = setTimeout(() => { if (vault && session) void sync(); }, 0); return () => clearTimeout(id); }, [vault, session, sync]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (vault && session && online && rows.some(r => !r.conflict && !r.nextRetryAt && (r.transportState === 'local_pending' || r.pendingPatch || r.files.some(f => f.uploadState !== 'complete')))) void sync();
    }, 500);
    return () => clearTimeout(timer);
  }, [vault, session, online, rows, sync]);
  function resetNotices() { setError(''); setMessage(''); }
  async function login(event) {
    event.preventDefault(); resetNotices(); setBusy(true);
    try { setSession(await request('session', logJSON('POST', { password }))); setPassword(''); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function unlock(event) {
    event.preventDefault(); resetNotices(); setBusy(true);
    try {
      const owner = session?.ownerId || ownerChoice || owners[0];
      if (!owner) throw Error('온라인 소유자 로그인 후 보관함을 설정해 주세요.');
      const unlocked = await unlockLogVault(owner, passphrase, { enroll: session?.ownerId === owner });
      if (session && trips.length) await unlocked.saveContext(trips.map(t => ({ id: t.id, title: t.title, calendarZone: t.calendarZone, fields: { 상태: t.fields.상태, 여행기간: t.fields.여행기간 } })));
      const cached = await unlocked.context(); setTrips(cached);
      setTripId(previous => cached.some(t => t.id === previous) ? previous : selectActiveTrip(cached) || '');
      activeVault.current = unlocked; setVault(unlocked); setPassphrase('');
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function capture(type, { files = [], moment = new Date(), force = false, sessionId } = {}) {
    if (!vault || saving.current) return;
    if (moment.getTime() - (clicks.current[type] || 0) < 650) return;
    clicks.current[type] = moment.getTime(); resetNotices();
    if (completedTrip && (!past || !pastDate)) { setError('완료 여행은 과거 기록 보완과 실제 날짜를 먼저 선택해 주세요.'); return; }
    if (past && !pastDate) { setError('실제 발생 날짜를 선택해 주세요.'); return; }
    if (type === 'meal_start' && openMeals.length && !force) { setMealChoice(true); return; }
    saving.current = true; setLocalBusy(true);
    try {
      if (files.length > MAX_ATTACHMENTS || files.some(f => !LOG_MIMES.includes(f.type) || f.size <= 0 || f.size > MAX_ATTACHMENT_BYTES)) throw Error('지원하는 이미지·음성 파일을 선택해 주세요. 파일당 3MB, 최대 8개입니다. 원본은 자동 압축하지 않습니다.');
      const mealSessionId = sessionId || (type === 'meal_start' ? crypto.randomUUID() : type === 'meal_end' ? openMeals.length === 1 ? openMeals[0].id : crypto.randomUUID() : null);
      const row = newCapture({ type, tripId: tripId || null, rawText: memo, place: place ? { name: place } : null, mealSessionId, pastDate: past ? pastDate : null }, moment);
      const assets = [];
      for (const file of files) {
        const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(n => n.toString(16).padStart(2, '0')).join('');
        assets.push({ attachmentId: crypto.randomUUID(), originalName: file.name, mimeType: file.type, byteSize: file.size, sha256, uploadState: 'pending', blob: file });
      }
      row.attachmentIds = assets.map(f => f.attachmentId); validateCapture(row);
      const local = { ...row, original: structuredClone(row), files: assets.map(file => { const meta = { ...file }; delete meta.blob; return meta; }), transportState: 'local_pending', reviewState: 'needs_review', applyState: 'not_started', revision: 1 };
      await vault.save(local, assets); await refreshLocal(); setMemo('');
      setMessage('기기에 기록했어요. 서버 수신·외부 반영은 별도 상태로 표시합니다.');
      if (locationConsent && navigator.geolocation) navigator.geolocation.getCurrentPosition(async pos => {
        // Add evidence via a revision; never change the immutable initial request.
        try { const saved = (await vault.list()).find(r => r.captureId === row.captureId);
          const location = { name: saved.place?.name || '', latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, evidence: 'user_consent' };
          saved.place = location; saved.pendingPatch = { ...saved.pendingPatch, place: location }; await vault.save(saved); await refreshLocal();
        } catch { setError('위치는 추가하지 못했지만 최초 기록은 기기에 유지됩니다.'); }
      }, () => setMessage('위치를 가져오지 못했습니다. 시각·메모 기록은 저장되어 있습니다.'), { timeout: 5000, maximumAge: 0 });
    } catch (e) { setError(`저장되지 않았습니다. ${e.message}`); } finally { saving.current = false; setLocalBusy(false); }
    void sync();
  }
  async function changeDetail(change) {
    resetNotices(); if (!detail) return;
    try {
      const local = rows.find(r => r.captureId === detail.captureId);
      if (local) { await vault.save({ ...local, ...change, pendingPatch: { ...local.pendingPatch, ...change } }); await refreshLocal(); void sync(); }
      else { await request(`captures/${detail.captureId}`, logJSON('PATCH', { revision: detail.revision, ...change })); await refreshServer(); }
      setMessage('검토 내용을 저장했어요. 외부 기록은 변경하지 않았습니다.');
    } catch (e) { setError(e.message); }
  }
  async function exportBackup() { try { const blob = new Blob([await exportLogBackup(vault)], { type: 'application/json' }); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'travel-log-encrypted-backup.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); } catch (e) { setError(e.message); } }
  async function importCapture(file) {
    try { const input = JSON.parse(await file.text()); const payload = validateCapture(input); if (session && payload.tripId && !session.trips.includes(payload.tripId)) throw Error('허용되지 않은 여행입니다.');
      if (payload.attachmentIds.length) throw Error('단축어 메타데이터 가져오기는 텍스트만 지원합니다. 원본 사진은 별도로 보관해 주세요.');
      const old = (await vault.list()).find(r => r.captureId === payload.captureId);
      if (old) { if (canonicalCapture(old.original) !== canonicalCapture(payload)) throw Error('동일 ID의 다른 원본입니다.'); setMessage('이미 보관된 기록입니다.'); return; }
      await vault.save({ ...payload, original: payload, files: [], transportState: 'local_pending', reviewState: 'needs_review', applyState: 'not_started', revision: 1 }); await refreshLocal(); setMessage('단축어 원본 ID와 시각을 기기에 보관했습니다.'); void sync();
    } catch (e) { setError(e.message); }
  }
  async function openDetail(row) {
    listScroll.current = { list: listRef.current?.scrollTop || 0, content: document.querySelector('.travel-content')?.scrollTop || 0 }; setSelected(row.captureId); setEditText(row.rawText || ''); setFieldDraft(row.fieldEvidence || {}); setPlan(null); setTargets([]);
    setPlaceDraft(row.place?.name || ''); setTripDraft(row.tripId || '');
    setTimeDraft({ day: row.localDate, wall: row.occurredAtUtc && row.timeZone ? localLogTime(row.occurredAtUtc, row.timeZone).wall.slice(0, 16) : '', zone: row.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone, dateOnly: row.timePrecision === 'date_only' });
  }
  function saveTime() {
    if (timeDraft.dateOnly) {
      try { const local = localLogTime(detail.capturedAtUtc, timeDraft.zone); void changeDetail({ occurredAtUtc: null, occurredEndAtUtc: null, localDate: timeDraft.day, timeZone: timeDraft.zone, offsetMinutes: local.offsetMinutes, timePrecision: 'date_only', timeEvidence: 'user' }); } catch { setError('날짜와 시간대를 확인해 주세요.'); }
      return;
    }
    const matches = resolveLogWallTime(timeDraft.wall, timeDraft.zone);
    if (matches.length !== 1) { setError(matches.length > 1 ? '일광 절약 시간 중복 시각입니다. 확정하지 않고 검토 대상으로 유지합니다.' : '존재하지 않거나 확인할 수 없는 현지 시각입니다.'); return; }
    const local = localLogTime(matches[0], timeDraft.zone);
    void changeDetail({ occurredAtUtc: matches[0], occurredEndAtUtc: null, localDate: local.localDate, timeZone: timeDraft.zone, offsetMinutes: local.offsetMinutes, timePrecision: 'minute', timeEvidence: 'user' });
  }
  const status = <>{error && <p role="alert" className="quick-log-error">{error}</p>}{message && <p role="status" className="quick-log-notice">{message}</p>}</>;
  return <section className="travel-section quick-log" aria-label="여행 빠른 기록">
    <header className="quick-log-header"><h1>Travel Quick Log</h1><button type="button" onClick={onExit}>여행으로 돌아가기</button></header>
    {!vault ? <div className="quick-log-lock">
      <h2>소유자 전용 기록 보관함</h2><p>여행 PIN은 열람용입니다. 개인 기록을 보려면 소유자 로그인과 기기 보관함 잠금 해제가 필요합니다.</p>
      {!session && <form onSubmit={login}><label>소유자 비밀번호<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={12} /></label><button disabled={busy || !online}>소유자 로그인</button><p>서버 설정 전에는 온라인 로그인을 사용할 수 없습니다.</p></form>}
      {(session || owners.length > 0) && <form onSubmit={unlock}>
        {!session && owners.length > 1 && <label>기기 보관함<select value={ownerChoice} onChange={e => setOwnerChoice(e.target.value)}>{owners.map(owner => <option key={owner}>{owner}</option>)}</select></label>}
        <label>{session && !owners.includes(session.ownerId) ? '새 기기 보관함 암호 (12자 이상)' : '기기 보관함 암호'}<input type="password" autoComplete="off" value={passphrase} onChange={e => setPassphrase(e.target.value)} required minLength={12} /></label><button disabled={busy}>기기 보관함 열기</button>
        <p>암호화된 기록은 이 브라우저에 보관됩니다. 암호를 분실하면 복구할 수 없습니다. 기기 데이터 삭제·OS 정리 전 백업해 주세요.</p></form>}
      <button type="button" onClick={() => backupPicker.current.click()}>암호화 백업 복원</button><input ref={backupPicker} type="file" accept="application/json" hidden onChange={async e => { try { await restoreLogBackup(await e.target.files[0].text()); setOwners(await vaultOwners()); setMessage('복원했습니다. 보관함 암호로 열어 주세요.'); } catch (err) { setError(err.message); } }} />
      {status}</div> : <>
      <div className="quick-log-toolbar"><button type="button" aria-pressed={mode === 'quicklog'} onClick={() => onModeChange('quicklog')}>빠른 기록</button><button type="button" aria-pressed={mode === 'inbox'} onClick={() => onModeChange('inbox')}>Travel Inbox</button>
        <button type="button" onClick={() => { activeVault.current = null; setVault(null); setRows([]); setServerRows([]); setDeviceToken(''); }}>기기 잠금</button></div>
      {!session && <form onSubmit={login}><label>전송을 위한 소유자 재로그인<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required minLength={12} /></label><button disabled={busy || !online}>소유자 로그인</button><p>오프라인 기록은 계속할 수 있습니다.</p></form>}
      <div className="quick-log-context"><label>기록할 여행<select value={tripId} onChange={e => { setTripId(e.target.value); setSelected(null); setPast(false); setPastDate(''); }}><option value="">미분류 · 여행 미지정</option>{trips.map(t => <option key={t.id} value={t.id}>{t.title} · {t.fields.상태}</option>)}</select></label>
        <p>{selectedTrip?.title || '미분류 보관함'} · 기기 현지 시간대 {Intl.DateTimeFormat().resolvedOptions().timeZone}<br />{online ? '온라인' : '오프라인 · 인터넷 연결 후 전송'} · 전송 대기 {rows.filter(r => r.transportState !== 'server_saved' || r.pendingPatch || r.files.some(f => f.uploadState !== 'complete')).length}건</p></div>
      {status}
      {mode === 'quicklog' ? <>
        <details className="quick-log-inputs" open={past || completedTrip || Boolean(memo) || Boolean(place)}><summary>장소·메모·과거 날짜 (선택)</summary><label>장소 (선택)<input value={place} onChange={e => setPlace(e.target.value)} maxLength={500} /></label><label>메모 원문 (선택)<textarea value={memo} onChange={e => setMemo(e.target.value)} maxLength={10000} /></label>
          <label className="quick-log-check"><input type="checkbox" checked={past} onChange={e => setPast(e.target.checked)} />과거 기록 보완 · 날짜만 아는 경우 시각 미정</label>{past && <label>실제 발생 날짜<input type="date" value={pastDate} onChange={e => setPastDate(e.target.value)} required /></label>}
          <label className="quick-log-check"><input type="checkbox" checked={locationConsent} onChange={e => setLocationConsent(e.target.checked)} />이번 화면에서 기록 시 위치 추가 허용 (백그라운드 추적 없음)</label></details>
        <div className="quick-action-grid">{Object.entries(LOG_TYPES).map(([type, label]) => <button type="button" key={type} disabled={localBusy} onClick={() => {
          const moment = new Date();
          if (['receipt', 'photo', 'voice'].includes(type)) { captureMoment.current = { type, moment }; picker.current.accept = type === 'voice' ? 'audio/*' : LOG_MIMES.filter(m => m.startsWith('image/')).join(','); picker.current.click(); }
          else void capture(type, { moment });
        }}><Icon name={{ arrival: 'pin', departure: 'arrowRight', meal_start: 'plus', meal_end: 'check', shopping: 'wallet', receipt: 'fileText', photo: 'image', voice: 'music', memo: 'fileText' }[type]} size={22} /><span>{label}</span></button>)}</div>
        <input ref={picker} type="file" multiple hidden onChange={e => { if (e.target.files.length && captureMoment.current) void capture(captureMoment.current.type, { files: [...e.target.files], moment: captureMoment.current.moment }); e.target.value = ''; }} />
        <p className="quick-log-caption">음성은 원본 파일 선택으로 수집합니다. 자동 전사·사진 분석·외부 반영은 아직 지원하지 않습니다. 파일당 최대 3MB · 최대 8개. 원본에 포함된 촬영·GPS 메타데이터는 파일과 함께 비공개 보관하며 분석하지 않습니다.</p>
        {mealChoice && <section className="quick-log-notice" aria-label="열린 식사 선택"><p>진행 중인 식사가 있습니다. 기존 시작 시각을 덮어쓰지 않습니다.</p><button onClick={() => { setMealChoice(false); void capture('memo', { sessionId: openMeals[0]?.id }); }}>이어서 기록</button><button onClick={async () => { setMealChoice(false); await capture('meal_end'); await capture('meal_start', { force: true }); }}>종료 후 새 식사</button><button onClick={() => setMealChoice(false)}>취소</button></section>}
        <section><h2>진행 중인 식사 {openMeals.length}건</h2>{openMeals.map(g => <p key={g.id}>{captureLabel(g.starts[0])} · 종료 시각 미확인</p>)}</section>
        <section><h2>최근 기록</h2><ul className="quick-log-list">{currentRows.slice().sort((a, b) => b.capturedAtUtc.localeCompare(a.capturedAtUtc)).slice(0, 5).map(row => <li key={row.captureId}><strong>{LOG_TYPES[row.type]}</strong><p>{captureLabel(row)}</p><span>{transportLabels[row.transportState]}</span></li>)}</ul></section>
      </> : <>
        <h2>Travel Inbox</h2><p>전송 · 검토 · 외부 반영을 따로 확인합니다. 서버 수신은 Notion 반영 완료를 뜻하지 않습니다.</p>
        <div className="quick-log-filters" aria-label="Inbox 필터">{filters.map(f => <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}>{f} {combined.filter(r => matchFilter(r, f)).length}</button>)}</div>
        <QuickLogFinancialReview rows={combined} tripId={tripId || null} />
        <div className="quick-inbox-workspace" data-detail={Boolean(detail)}><div ref={listRef} className="quick-inbox-list"><ul className="quick-log-list">{visible.map(row => <li key={row.captureId}><button aria-pressed={selected === row.captureId} onClick={() => openDetail(row)}><strong>{LOG_TYPES[row.type]} · {row.place?.name || '장소 미확인'}</strong><p>{captureLabel(row)}</p><p>{row.rawText || '메모 없음'}</p><span>{transportLabels[row.transportState]} · {row.reviewState === 'deferred' ? '보류' : '검토 필요'} · {row.files?.length ?? row.attachmentIds.length}개 첨부 · {row.applyState === 'applied' ? '반영 완료' : '외부 미반영'}</span></button></li>)}</ul>{!visible.length && <p>조건에 맞는 기록이 없습니다.</p>}</div>
        {detail && <section className="quick-log-detail" aria-label="기록 상세"><button onClick={() => { setSelected(null); requestAnimationFrame(() => { if (listRef.current) listRef.current.scrollTop = listScroll.current.list || 0; const content = document.querySelector('.travel-content'); if (content) content.scrollTop = listScroll.current.content || 0; }); }}>목록으로 돌아가기</button><h3>{LOG_TYPES[detail.type]}</h3><p>{captureLabel(detail)}</p><p>수집 UTC {detail.capturedAtUtc}<br />서버 수신 {detail.receivedAtUtc || '미수신'}</p>
          <label>메모 원문 정정<textarea value={editText} onChange={e => setEditText(e.target.value)} /></label><button onClick={() => changeDetail({ rawText: editText })}>정정 저장</button><button onClick={() => changeDetail({ reviewState: 'deferred' })}>보류</button><button onClick={() => changeDetail({ reviewState: 'needs_review' })}>검토 재개</button>
          <label>방문 장소 정정<input value={placeDraft} onChange={e => setPlaceDraft(e.target.value)} maxLength={500} /></label><button onClick={() => changeDetail({ place: placeDraft ? { ...detail.place, name: placeDraft } : null })}>장소 정정 저장</button>
          <label>이 기록의 여행 지정<select value={tripDraft} onChange={e => setTripDraft(e.target.value)}><option value="">미분류</option>{trips.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label><button onClick={() => changeDetail({ tripId: tripDraft || null })}>여행 지정 저장</button>
          <fieldset><legend>실제 발생 시각 정정</legend><label className="quick-log-check"><input type="checkbox" checked={timeDraft.dateOnly} onChange={e => setTimeDraft(p => ({ ...p, dateOnly: e.target.checked }))} />날짜만 알고 시각은 미정</label>
            {timeDraft.dateOnly ? <label>실제 날짜<input type="date" value={timeDraft.day} onChange={e => setTimeDraft(p => ({ ...p, day: e.target.value }))} /></label> : <label>현지 실제 시각<input type="datetime-local" value={timeDraft.wall} onChange={e => setTimeDraft(p => ({ ...p, wall: e.target.value }))} /></label>}
            <label>발생지 시간대 (IANA)<input value={timeDraft.zone} onChange={e => setTimeDraft(p => ({ ...p, zone: e.target.value }))} placeholder="Asia/Shanghai" /></label><button onClick={saveTime}>실제 시각 정정 저장</button></fieldset>
          <p>원본 시각과 최초 요청은 이력으로 보존합니다. 외부 기록은 변경하지 않습니다.</p>
          <QuickLogOriginals key={detail.captureId} row={detail} vault={vault} />
          <fieldset><legend>거래 구분·관계 검토</legend><p>주문표와 환전·ATM은 실지출에서 제외합니다. 환불은 원결제 기록을 선택해 주세요. 선택한 구분·관계는 사용자 확인 근거로 저장됩니다.</p>
            <label>거래 구분<select aria-label="거래 구분" value={fieldDraft.financialKind?.confidenceStatus === 'confirmed' ? fieldDraft.financialKind.value || '' : ''} onChange={e => setFieldDraft(prev => ({ ...prev, financialKind: { value: e.target.value || null, confidenceStatus: e.target.value ? 'confirmed' : 'unknown', evidenceType: 'user' } }))}><option value="">미확인</option>{Object.entries(FINANCIAL_KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            {[['originalCaptureId', '환불 원결제', 'payment'], ['orderCaptureId', '연결 주문표', 'order']].map(([key, label, kind]) => <label key={key}>{label}<select aria-label={label} value={fieldDraft[key]?.value || ''} onChange={e => setFieldDraft(prev => ({ ...prev, [key]: { value: e.target.value || null, confidenceStatus: e.target.value ? 'confirmed' : 'unknown', evidenceType: 'user' } }))}><option value="">연결 없음</option>{combined.filter(r => r.captureId !== detail.captureId && r.tripId === detail.tripId && r.fieldEvidence?.financialKind?.confidenceStatus === 'confirmed' && r.fieldEvidence.financialKind.value === kind).map(r => <option key={r.captureId} value={r.captureId}>{r.place?.name || r.rawText?.slice(0, 40) || '장소 미확인'} · {captureLabel(r)} · {r.captureId.slice(0, 8)}</option>)}</select></label>)}
          </fieldset>
          <fieldset><legend>필드별 확인 · 원본과 별도 보관</legend>{Object.entries({ amount: '실결제 금액', currency: '통화', paidKrw: '원화 확정 청구액', transactionId: '거래 식별 근거', paymentChannel: '결제 채널', fundingMethod: '자금 수단', placeId: '확인된 지점 UUID', mealRecordId: '기존 식단 UUID', visitMode: '이용 방식 (onsite/online/delivery)' }).map(([key, label]) => <div key={key}><label>{label}<input value={fieldDraft[key]?.value ?? ''} onChange={e => setFieldDraft(prev => ({ ...prev, [key]: { value: e.target.value || null, confidenceStatus: prev[key]?.confidenceStatus || 'unknown', evidenceType: 'user' } }))} /></label><label>{label} 확인 상태<select aria-label={`${label} 확인 상태`} value={fieldDraft[key]?.confidenceStatus || 'unknown'} onChange={e => setFieldDraft(prev => ({ ...prev, [key]: { value: prev[key]?.value ?? null, confidenceStatus: e.target.value, evidenceType: 'user' } }))}><option value="unknown">미확인</option><option value="estimated">추정</option><option value="confirmed">사용자 확인</option></select></label></div>)}
          {['consumed', 'visitConfirmed'].map(key => <label key={key}>{key === 'consumed' ? '실제 개인 섭취' : '실제 현장 방문'}<select value={fieldDraft[key]?.value === true ? 'yes' : fieldDraft[key]?.value === false ? 'no' : ''} onChange={e => setFieldDraft(prev => ({ ...prev, [key]: { value: e.target.value === '' ? null : e.target.value === 'yes', confidenceStatus: e.target.value === '' ? 'unknown' : 'confirmed', evidenceType: 'user' } }))}><option value="">미확인</option><option value="yes">확인됨</option><option value="no">하지 않음</option></select></label>)}<button onClick={() => changeDetail({ fieldEvidence: fieldDraft })}>필드 확인 내용 저장</button></fieldset>
          <fieldset><legend>반영 계획 미리보기 · 실제 쓰기 없음</legend>{['schedule', 'place', 'visit', 'expense', 'receipt', 'meal', 'food', 'water'].map(t => <label className="quick-log-check" key={t}><input type="checkbox" checked={targets.includes(t)} onChange={e => setTargets(prev => e.target.checked ? [...prev, t] : prev.filter(x => x !== t))} />{{ schedule: '여행 일정', place: 'Place Notes 장소', visit: 'Place Notes 방문', expense: '지출', receipt: '영수증', meal: 'Meal Note 식단', food: '섭취량', water: '수분' }[t]}</label>)}</fieldset>
          <button disabled={!session || detail.transportState !== 'server_saved'} onClick={async () => { try { setPlan(await request(`captures/${detail.captureId}/approve`, logJSON('POST', { revision: detail.serverRevision || detail.revision, targets, dryRun: true }))); } catch (e) { setError(e.message); } }}>반영 계획 확인 (Dry Run)</button><p>실제 승인·Notion/Place Notes/Meal Note 반영은 서버 어댑터와 권한 승인 전까지 비활성화되어 있습니다.</p>
          {plan && <div role="status"><p>외부 쓰기 0건 · 승인·반영되지 않았습니다.</p>{plan.issues.map(i => <p key={i}>{i}</p>)}{plan.plans.map(p => <p key={p.target}>{p.target}: {p.state === 'ready_for_adapter' ? '어댑터 설정 필요' : p.required.join(' · ')}</p>)}</div>}
          {detail.error && <p role="alert">{detail.error}</p>}
        </section>}</div>
      </>}
      <section className="quick-log-settings"><h2>기기 보관·전송</h2><button disabled={busy || !online || !session} onClick={() => sync(true)}>대기 기록 다시 보내기</button><button onClick={exportBackup}>암호화 백업 내보내기</button><button onClick={() => importPicker.current.click()}>단축어 기록 JSON 가져오기</button><input ref={importPicker} type="file" accept="application/json" hidden onChange={e => { if (e.target.files[0]) void importCapture(e.target.files[0]); e.target.value = ''; }} />
        <p>앱 종료 중 전송은 보장하지 않습니다. 온라인 복귀·다시 열기·수동 재전송을 이용해 주세요. 전송 후에도 기기 원본을 자동 삭제하지 않습니다.</p>
        {session && <details><summary>단축어 기기 토큰 관리</summary><p>수집 전용 · 조회/승인 불가 · 30일 만료. 기기에서만 보관하고 공유하지 마세요.</p><button onClick={async () => { try { const d = await request('devices', logJSON('POST', { label: 'iPhone Quick Log', trips: session.trips })); setDeviceToken(d.token); setDevices((await request('devices')).devices); } catch (e) { setError(e.message); } }}>수집 전용 기기 키 생성</button>{deviceToken && <label>지금 한 번만 표시되는 기기 키<textarea readOnly value={deviceToken} autoComplete="off" /></label>}<button onClick={async () => { try { setDevices((await request('devices')).devices); } catch (e) { setError(e.message); } }}>등록 기기 조회</button>{devices.map(d => <p key={d.id}>{d.label} · {d.revoked ? '폐기됨' : '활성'} <button disabled={d.revoked} onClick={async () => { await request(`devices/${d.id}`, { method: 'DELETE' }); setDevices((await request('devices')).devices); setDeviceToken(''); }}>기기 키 폐기</button></p>)}</details>}
        <details><summary>하루 마감 점검</summary>{(() => { const review = dailyReview(rows, tripId || null, new Date().toLocaleDateString('en-CA')); return <p>열린 식사 {review.openMeals.length} · 원본 확인 {review.unresolved.length} · 첨부 대기 {review.pendingAttachments.length} · 미반영 영수증 {review.unappliedReceipts.length}건. 자동 완료하지 않습니다.</p>; })()}</details>
        {session && <button onClick={async () => { try { await request('session', { method: 'DELETE' }); } finally { activeVault.current = null; setSession(null); setVault(null); setRows([]); setServerRows([]); setDeviceToken(''); } }}>소유자 로그아웃</button>}
      </section>
    </>}
  </section>;
}
