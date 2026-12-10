import { useEffect, useState } from 'react';
import { MAX_BACKUP_BYTES, restoreLogBackup } from '../quickLogVault.js';

export default function QuickLogBackupRestore({ onRestored }) {
  const [file, setFile] = useState(null), [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    const clear = () => { if (document.hidden) setPassword(''); };
    document.addEventListener('visibilitychange', clear);
    return () => document.removeEventListener('visibilitychange', clear);
  }, []);
  async function restore(event) {
    event.preventDefault(); setError('');
    if (!file) { setError('암호화 백업 파일을 선택해 주세요.'); return; }
    if (file.size > MAX_BACKUP_BYTES) { setError('백업 파일은 64MiB 이하여야 합니다.'); return; }
    setBusy(true);
    try {
      const result = await restoreLogBackup(await file.text(), password);
      setFile(null); await onRestored(result); event.target.reset();
    } catch (e) { setError(e.message); }
    finally { setPassword(''); setBusy(false); }
  }
  return <details><summary>암호화 백업 복원</summary><form onSubmit={restore} aria-label="백업 복원">
    <p>새 브라우저에만 복원합니다. 기존 보관함은 덮어쓰지 않습니다. 암호·전체 원문·사진 해시를 확인한 뒤 한 번에 저장합니다.</p>
    <label>암호화 백업 파일<input type="file" accept="application/json,.json" disabled={busy} onChange={e => { setFile(e.target.files[0] || null); setError(''); }} /></label>
    <label>백업 보관함 암호<input type="password" autoComplete="off" required minLength={12} value={password} disabled={busy} onChange={e => setPassword(e.target.value)} /></label>
    <button disabled={busy}>{busy ? '백업 검증 중…' : '검증 후 복원'}</button>
    {error && <p role="alert">{error}</p>}
  </form></details>;
}
