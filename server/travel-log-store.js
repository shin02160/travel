import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { logError } from '../src/quickLogModel.js';
import { claimLogOperation } from './travel-log-operation.js';

export const stableJSON = value => JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
export const digest = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : stableJSON(value)).digest('hex');

// Development/test adapter. Never use a Vercel function's ephemeral filesystem.
export function sqliteLogStore(filename = ':memory:') {
  if (filename !== ':memory:') mkdirSync(dirname(resolve(filename)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS log_records (kind TEXT NOT NULL, owner TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL, bytes BLOB, PRIMARY KEY(kind,owner,id)); PRAGMA user_version=1;');
  const get = (kind, owner, id) => {
    const row = db.prepare('SELECT value FROM log_records WHERE kind=? AND owner=? AND id=?').get(kind, owner, id);
    return row ? JSON.parse(row.value) : null;
  };
  const put = (kind, owner, id, value, bytes = null) => db.prepare('INSERT INTO log_records VALUES(?,?,?,?,?) ON CONFLICT(kind,owner,id) DO UPDATE SET value=excluded.value,bytes=COALESCE(excluded.bytes,log_records.bytes)').run(kind, owner, id, JSON.stringify(value), bytes);
  const list = (kind, owner) => db.prepare('SELECT value FROM log_records WHERE kind=? AND owner=? ORDER BY id').all(kind, owner).map(r => JSON.parse(r.value));
  const transaction = fn => { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
  const capture = (owner, id) => {
    const row = get('capture', owner, id);
    if (!row || row.deletedAt) return null;
    const result = { ...row }; delete result.initialHash;
    return { ...result, attachments: row.attachmentIds.map(id => get('attachment', owner, id) ?? { attachmentId: id, uploadState: 'pending' }) };
  };
  return {
    get, put, list, transaction, capture,
    batch(entries) { return transaction(() => { for (const e of entries) put(e.kind, e.owner, e.id, e.value); }); },
    claimOperation(owner, seed, now, leaseMs) { return transaction(() => { const row = claimLogOperation(get('operation', owner, seed.operationId), seed, now, leaseMs); put('operation', owner, seed.operationId, row); return row; }); },
    finishOperation(owner, entry, mapping = null) {
      return transaction(() => {
        const current = get('operation', owner, entry.operationId);
        if (current?.claimToken !== entry.claimToken || current.state !== 'running') throw logError('operation_lease_lost', 409);
        if (mapping) put('mapping', owner, mapping.key, { id: mapping.id });
        put('operation', owner, entry.operationId, entry); return entry;
      });
    },
    initAttachment(owner, item) {
      return transaction(() => {
        const old = get('attachment', owner, item.attachmentId);
        if (old && ['captureId', 'sha256', 'byteSize', 'mimeType'].some(k => old[k] !== item[k])) throw logError('attachment_conflict', 409);
        if (!old) put('attachment', owner, item.attachmentId, item);
        return old || item;
      });
    },
    stageAttachment(owner, id, expected, bytes) {
      return transaction(() => {
        const item = get('attachment', owner, id);
        if (!item || ['captureId', 'sha256', 'byteSize', 'mimeType'].some(k => item[k] !== expected[k])) throw logError('attachment_conflict', 409);
        if (item.uploadState !== 'complete') put('attachment', owner, id, { ...item, uploadState: 'staged' }, bytes);
      });
    },
    completeAttachment(owner, id) {
      return transaction(() => {
        const item = get('attachment', owner, id);
        if (!item || !db.prepare('SELECT bytes FROM log_records WHERE kind=? AND owner=? AND id=?').get('attachment', owner, id)?.bytes) throw logError('attachment_missing', 409);
        put('attachment', owner, id, { ...item, uploadState: 'complete' });
      });
    },
    create(owner, payload) {
      return transaction(() => {
        const old = get('capture', owner, payload.captureId), hash = digest(payload);
        if (old) { if (old.initialHash !== hash || old.deletedAt) throw logError('idempotency_conflict', 409); return { row: capture(owner, old.captureId), duplicate: true }; }
        const now = new Date().toISOString();
        put('capture', owner, payload.captureId, { ...payload, ownerId: owner, receivedAtUtc: now, createdAt: now, updatedAt: now,
          transportState: 'server_saved', reviewState: 'needs_review', applyState: 'not_started', revision: 1, fieldEvidence: {}, targets: [], initialHash: hash });
        return { row: capture(owner, payload.captureId), duplicate: false };
      });
    },
    patch(owner, id, revision, change) {
      return transaction(() => {
        const row = get('capture', owner, id);
        if (!row || row.deletedAt) throw logError('not_found', 404);
        if (row.revision !== revision) throw logError('revision_conflict', 409);
        put('history', owner, `${id}:${revision}`, row);
        put('capture', owner, id, { ...row, ...change, revision: revision + 1, updatedAt: new Date().toISOString() });
        return capture(owner, id);
      });
    },
    bytes(owner, id) { const row = db.prepare('SELECT bytes FROM log_records WHERE kind=? AND owner=? AND id=?').get('attachment', owner, id); return row?.bytes ? Buffer.from(row.bytes) : null; },
    rate(key, limit, now = Date.now()) {
      return transaction(() => { const old = get('rate', '', key); const row = old?.until > now ? old : { count: 0, until: now + 15 * 60_000 };
        if (row.count >= limit) return false; put('rate', '', key, { ...row, count: row.count + 1 }); return true; });
    },
    close: () => db.close(),
  };
}

const instances = new Map();
export async function configuredLogStore(env) {
  if (env.TRAVEL_LOG_STORE === 'postgres') {
    const { configuredPostgresLogStore } = await import('./travel-log-postgres.js');
    return configuredPostgresLogStore(env);
  }
  if (env.VERCEL || env.NODE_ENV === 'production' || env.TRAVEL_LOG_STORE !== 'sqlite' || env.TRAVEL_LOG_LOCAL_SANDBOX !== 'true') return null;
  const filename = resolve(env.TRAVEL_LOG_SQLITE_PATH || '.travel-log-dev/inbox.sqlite');
  if (!instances.has(filename)) instances.set(filename, sqliteLogStore(filename));
  return instances.get(filename);
}
