const DB_NAME = 'travel-quick-log-v1';
const request = req => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
async function database() {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { for (const name of ['vaults', 'captures', 'blobs']) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: 'id' }); };
  return request(req);
}
async function read(store, id) { const db = await database(); try { return await request(db.transaction(store).objectStore(store).get(id)); } finally { db.close(); } }
async function entries(store) { const db = await database(); try { return await request(db.transaction(store).objectStore(store).getAll()); } finally { db.close(); } }
async function writeBatch(values) {
  const db = await database();
  try { await new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(values.map(v => v.store))], 'readwrite');
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || Error('storage_aborted'));
    for (const value of values) tx.objectStore(value.store).put(value.value);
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
      return { format: 'travel-quick-log-encrypted-v1', vault, captures: (await entries('captures')).filter(v => v.id.startsWith(prefix)), blobs: (await entries('blobs')).filter(v => v.id.startsWith(prefix)) };
    },
  };
}
export async function exportLogBackup(vault) {
  const data = await vault.exportEncrypted();
  const toBase64 = buffer => { let out = ''; for (const byte of new Uint8Array(buffer)) out += String.fromCharCode(byte); return btoa(out); };
  return JSON.stringify(data, (_, v) => v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? { binary: toBase64(v instanceof ArrayBuffer ? v : v.buffer) } : v);
}
export async function restoreLogBackup(text) {
  const data = JSON.parse(text, (_, v) => v && Object.keys(v).length === 1 && typeof v.binary === 'string' ? Uint8Array.from(atob(v.binary), c => c.charCodeAt(0)).buffer : v);
  if (data?.format !== 'travel-quick-log-encrypted-v1' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(data.vault?.id || '') || !Array.isArray(data.captures) || !Array.isArray(data.blobs)) throw Error('지원하지 않는 백업 파일입니다.');
  const sealed = item => item && item.cipher instanceof ArrayBuffer && item.cipher.byteLength >= 16 && item.cipher.byteLength <= 4 * 1024 * 1024 && item.iv instanceof ArrayBuffer && item.iv.byteLength === 12;
  if (!(data.vault.salt instanceof ArrayBuffer) || data.vault.salt.byteLength !== 16 || !sealed(data.vault.check) || data.vault.check.id !== `vault:${data.vault.id}` || data.vault.context && (!sealed(data.vault.context) || data.vault.context.id !== `context:${data.vault.id}`)) throw Error('손상된 백업입니다.');
  const existing = await read('vaults', data.vault.id);
  if (existing) throw Error('기존 보관함을 덮어쓰지 않습니다. 별도 브라우저에서 복원해 주세요.');
  if ([...data.captures, ...data.blobs].some(v => typeof v.id !== 'string' || !v.id.startsWith(`${data.vault.id}:`) || !(v.cipher instanceof ArrayBuffer) || v.cipher.byteLength > 4 * 1024 * 1024 || !(v.iv instanceof ArrayBuffer) || v.iv.byteLength !== 12)) throw Error('손상된 백업입니다.');
  await writeBatch([{ store: 'vaults', value: data.vault }, ...data.captures.map(value => ({ store: 'captures', value })), ...data.blobs.map(value => ({ store: 'blobs', value }))]);
}
