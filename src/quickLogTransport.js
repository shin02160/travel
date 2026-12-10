const prefix = '/api/travel-log/';
const messages = { owner_required: '소유자 로그인이 만료되었습니다. 기기 기록은 유지합니다.', travel_log_setup_required: '서버 Inbox 설정이 필요합니다. 기기 기록은 전송하지 않았습니다.', travel_log_disabled: '서버 수집이 비활성화되어 있습니다.', revision_conflict: '서버의 새 버전을 먼저 확인해 주세요.', idempotency_conflict: '같은 ID의 다른 원본입니다. 자동 덮어쓰기를 중단했습니다.', trip_forbidden: '이 여행의 쓰기 권한이 없습니다.', integration_setup_required: '외부 연동은 아직 활성화되지 않았습니다.' };
export async function logRequest(path, options = {}) {
  const response = await fetch(`${prefix}${path}`, { credentials: 'same-origin', cache: 'no-store', ...options });
  let data;
  try { data = await response.json(); } catch { throw Error('서버 응답을 확인할 수 없습니다. 기기 기록을 유지합니다.'); }
  if (!response.ok) { const error = new Error(messages[data.error] || '전송에 실패했습니다. 원본을 유지합니다.'); error.status = response.status; error.code = data.error; throw error; }
  return data;
}
export const logJSON = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const flights = new WeakMap();
export function syncLogVault(vault, { request = logRequest, online = () => navigator.onLine, onChange = () => {}, onAuthRequired = () => {} } = {}) {
  if (flights.has(vault)) return flights.get(vault);
  const job = (async () => {
    const rows = await vault.list();
    const persist = async (row, appliedPatch) => {
      const current = (await vault.list()).find(r => r.captureId === row.captureId);
      if (!current) return;
      const next = { ...current };
      for (const key of ['files', 'receivedAtUtc', 'serverRevision', 'transportState', 'attempts', 'nextRetryAt', 'error', 'conflict']) {
        if (row[key] === undefined) delete next[key]; else next[key] = row[key];
      }
      if (appliedPatch && JSON.stringify(current.pendingPatch) === JSON.stringify(appliedPatch)) delete next.pendingPatch;
      await vault.save(next);
    };
    for (const row of rows) {
      if (!online()) break;
      if (row.transportState === 'server_saved' && !row.pendingPatch && row.files.every(f => f.uploadState === 'complete')) continue;
      if (row.conflict || row.nextRetryAt > Date.now()) continue;
      try {
        const receipt = await request('captures', { ...logJSON('POST', row.original), headers: { 'Content-Type': 'application/json', 'Idempotency-Key': row.captureId } });
        row.receivedAtUtc = receipt.receivedAtUtc;
        const expectedRevision = row.serverRevision ?? receipt.revision;
        if (row.pendingPatch && expectedRevision !== receipt.revision) { const e = Error('서버 버전이 변경되었습니다. 정정 내용을 기기에 유지합니다.'); e.status = 409; throw e; }
        row.serverRevision = receipt.revision;
        for (const file of row.files.filter(f => f.uploadState !== 'complete')) {
          const meta = { captureId: row.captureId, ...file };
          const init = await request('uploads/init', logJSON('POST', meta));
          if (init.uploadState !== 'complete') {
            await request(`uploads/${file.attachmentId}`, { method: 'PUT', headers: { 'Content-Type': file.mimeType }, body: await vault.blob(row.captureId, file) });
            await request('uploads/complete', logJSON('POST', { captureId: row.captureId, attachmentId: file.attachmentId }));
          }
          file.uploadState = 'complete'; await persist(row);
        }
        if (row.pendingPatch) {
          const saved = await request(`captures/${row.captureId}`, logJSON('PATCH', { ...row.pendingPatch, revision: row.serverRevision }));
          row.serverRevision = saved.revision;
        }
        row.transportState = 'server_saved'; row.attempts = 0; row.nextRetryAt = 0; delete row.error; delete row.conflict;
      } catch (error) {
        row.transportState = error.status === 401 ? 'blocked_auth' : 'retryable_error';
        row.error = error.message; row.conflict = error.status === 409 || error.status === 403 || error.status === 400;
        row.attempts = (row.attempts || 0) + 1; row.nextRetryAt = Date.now() + Math.min(300000, 1000 * 2 ** Math.min(row.attempts, 8));
        await persist(row); onChange(); if (error.status === 401) { onAuthRequired(); break; } continue;
      }
      await persist(row, row.pendingPatch); onChange();
    }
  })().finally(() => flights.delete(vault));
  flights.set(vault, job); return job;
}
