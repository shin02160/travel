const DB_NAME = 'travel-quick-log-v1';
const request = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
async function database() {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { for (const name of ['vaults', 'captures', 'blobs']) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' }); };
  return request(req);
}
async function read(store, id) { const db = await database(); try { return await request(db.transaction(store).objectStore(store).get(id)); } finally { db.close(); } }
async function entries(store) { const db = await database(); try { return await request(db.transaction(store).objectStore(store).getAll()); } finally { db.close(); } }
async function writeBatch(values, { insertOnly = false } = {}) {
  const db = await database();
  try { await new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(values.map(v => v.store))], 'readwrite');
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || Error('storage_aborted'));
    for (const value of values) tx.objectStore(value.store)[insertOnly ? 'add' : 'put'](value.value);
  }); } finally { db.close(); }
}
async function keyFor(passphrase, salt) {
  const raw = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key, id, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) }, key, bytes);
  return { id, iv, cipher };
}
async function unseal(key, item) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: item.iv, additionalData: new TextEncoder().encode(item.id) }, key, item.cipher); }
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const decode = bytes => JSON.parse(new TextDecoder().decode(bytes));
export async function vaultOwners() { return (await entries('vaults')).map(v => v.id); }
export async function unlockLogVault(ownerId, passphrase, { enroll = false } = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < 12) throw Error('기기 보관함 암호는 12자 이상으로 설정해 주세요.');
  let vault = await read('vaults', ownerId);
  if (!vault && !enroll) throw Error('온라인 소유자 로그인 후 기기 보관함을 설정해 주세요.');
  const salt = vault?.salt || crypto.getRandomValues(new Uint8Array(16));
  const key = await keyFor(passphrase, salt);
  if (vault) {
    try { if (decode(await unseal(key, vault.check)) !== 'travel-log-v1') throw Error(); } catch { throw Error('기기 보관함 암호가 일치하지 않습니다.'); }
  } else {
    vault = { id: ownerId, salt, check: await seal(key, `vault:${ownerId}`, encode('travel-log-v1')) };
    await writeBatch([{ store: 'vaults', value: vault }]);
  }
  const prefix = `${ownerId}:`;
  return {
    ownerId,
    async context() { const meta = await read('vaults', ownerId); return meta.context ? decode(await unseal(key, meta.context)) : []; },
    async saveContext(trips) { const meta = await read('vaults', ownerId); meta.context = await seal(key, `context:${ownerId}`, encode(trips)); await writeBatch([{ store: 'vaults', value: meta }]); },
    async list() { return Promise.all((await entries('captures')).filter(v => v.id.startsWith(prefix)).map(async v => decode(await unseal(key, v)))); },
    async save(row, files = []) {
      const values = [{ store: 'captures', value: await seal(key, `${prefix}${row.captureId}`, encode(row)) }];
      for (const file of files) values.push({ store: 'blobs', value: await seal(key, `${prefix}${row.captureId}:${file.attachmentId}`, await file.blob.arrayBuffer()) });
      await writeBatch(values);
    },
    async blob(captureId, attachment) {
      const item = await read('blobs', `${prefix}${captureId}:${attachment.attachmentId}`);
      if (!item) throw Error('기기에 원본 파일이 없습니다. 전송 완료로 표시하지 않았습니다.');
      return new Blob([await unseal(key, item)], { type: attachment.mimeType });
    },
    async exportEncrypted() {
      const db = await database();
      try {
        // One read transaction prevents mixing captures, files and context from different saves.
        const tx = db.transaction(['vaults', 'captures', 'blobs']);
        const [latest, captures, blobs] = await Promise.all([request(tx.objectStore('vaults').get(ownerId)), request(tx.objectStore('captures').getAll()), request(tx.objectStore('blobs').getAll())]);
        return { format: 'travel-quick-log-encrypted-v1', vault: latest, captures: captures.filter(v => v.id.startsWith(prefix)), blobs: blobs.filter(v => v.id.startsWith(prefix)) };
      } finally { db.close(); }
    },
  };
}
export async function exportLogBackup(vault) {
  const data = await vault.exportEncrypted();
  const toBase64 = bytes => { const chunks = []; for (let i = 0; i < bytes.length; i += 32768) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 32768))); return btoa(chunks.join('')); };
  const text = JSON.stringify(data, (_, v) => v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? { binary: toBase64(v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } : v);
  if (new Blob([text]).size > MAX_BACKUP_BYTES) throw Error('백업 크기가 64MiB를 초과합니다. 원본을 삭제하지 말고 별도 보관해 주세요.');
  return text;
}
export async function restoreLogBackup(text, passphrase) {
  if (typeof text !== 'string' || new Blob([text]).size > MAX_BACKUP_BYTES) throw Error('백업 파일은 64MiB 이하여야 합니다.');
  if (typeof passphrase !== 'string' || passphrase.length < 12) throw Error('백업을 만든 기기 보관함 암호를 입력해 주세요.');
  const data = JSON.parse(text, (_, v) => v && Object.keys(v).length === 1 && typeof v.binary === 'string' ? Uint8Array.from(atob(v.binary), c => c.charCodeAt(0)).buffer : v);
  if (data?.format !== 'travel-quick-log-encrypted-v1' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(data.vault?.id || '') || !Array.isArray(data.captures) || !Array.isArray(data.blobs)) throw Error('지원하지 않는 백업 파일입니다.');
  const sealed = item => item && item.cipher instanceof ArrayBuffer && item.cipher.byteLength >= 16 && item.cipher.byteLength <= 4 * 1024 * 1024 && item.iv instanceof ArrayBuffer && item.iv.byteLength === 12;
  if (!(data.vault.salt instanceof ArrayBuffer) || data.vault.salt.byteLength !== 16 || !sealed(data.vault.check) || data.vault.check.id !== `vault:${data.vault.id}` || data.vault.context && (!sealed(data.vault.context) || data.vault.context.id !== `context:${data.vault.id}`)) throw Error('손상된 백업입니다.');
  const existing = await read('vaults', data.vault.id);
  if (existing) throw Error('기존 보관함을 덮어쓰지 않습니다. 별도 브라우저에서 복원해 주세요.');
  if ([...data.captures, ...data.blobs].some(v => typeof v.id !== 'string' || !v.id.startsWith(`${data.vault.id}:`) || !(v.cipher instanceof ArrayBuffer) || v.cipher.byteLength > 4 * 1024 * 1024 || !(v.iv instanceof ArrayBuffer) || v.iv.byteLength !== 12)) throw Error('손상된 백업입니다.');
  if (data.captures.length > 10000 || data.blobs.length > 80000 || new Set(data.captures.map(v => v.id)).size !== data.captures.length || new Set(data.blobs.map(v => v.id)).size !== data.blobs.length) throw Error('손상된 백업입니다.');
  const key = await keyFor(passphrase, data.vault.salt);
  try { if (decode(await unseal(key, data.vault.check)) !== 'travel-log-v1') throw Error(); } catch { throw Error('백업 암호가 일치하지 않거나 파일이 손상되었습니다.'); }
  const prefix = `${data.vault.id}:`, expected = new Map();
  try {
    if (data.vault.context) {
      const context = decode(await unseal(key, data.vault.context));
      if (!Array.isArray(context) || context.some(t => !UUID.test(t.id) || typeof t.title !== 'string' || !t.fields || typeof t.fields !== 'object')) throw Error();
    }
    for (const sealedRow of data.captures) {
      const row = decode(await unseal(key, sealedRow));
      validateCapture(capturePayload(row)); validateCapture(row.original);
      if (sealedRow.id !== `${prefix}${row.captureId}` || row.original.captureId !== row.captureId || !Array.isArray(row.files) || new Set(row.files.map(f => f.attachmentId)).size !== row.files.length) throw Error();
      if (row.attachmentIds.length !== row.files.length || row.original.attachmentIds.length !== row.attachmentIds.length || row.original.attachmentIds.some(id => !row.attachmentIds.includes(id))) throw Error();
      for (const file of row.files) {
        if (!row.attachmentIds.includes(file.attachmentId) || !UUID.test(file.attachmentId) || !LOG_MIMES.includes(file.mimeType) || typeof file.originalName !== 'string' || file.originalName.length > 200 || !Number.isInteger(file.byteSize) || file.byteSize < 1 || file.byteSize > MAX_ATTACHMENT_BYTES || !/^[\da-f]{64}$/.test(file.sha256)) throw Error();
        expected.set(`${sealedRow.id}:${file.attachmentId}`, file);
      }
    }
    if (expected.size !== data.blobs.length) throw Error();
    for (const sealedBlob of data.blobs) {
      const metadata = expected.get(sealedBlob.id);
      if (!metadata) throw Error();
      const bytes = await unseal(key, sealedBlob);
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join('');
      if (bytes.byteLength !== metadata.byteSize || sha !== metadata.sha256) throw Error();
    }
  } catch { throw Error('백업 원문·첨부 검증에 실패했습니다. 기존 자료는 변경하지 않았습니다.'); }
  await writeBatch([{ store: 'vaults', value: data.vault }, ...data.captures.map(value => ({ store: 'captures', value })), ...data.blobs.map(value => ({ store: 'blobs', value }))], { insertOnly: true });
  return { ownerId: data.vault.id, captures: data.captures.length, attachments: data.blobs.length };
}
import { UUID, capturePayload, validateCapture, LOG_MIMES, MAX_ATTACHMENT_BYTES } from './quickLogModel.js';
export const MAX_BACKUP_BYTES = 64 * 1024 * 1024;
