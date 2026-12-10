import { AsyncLocalStorage } from 'node:async_hooks';
import { logError } from '../src/quickLogModel.js';
import { digest } from './travel-log-store.js';
import { claimLogOperation } from './travel-log-operation.js';

// A pg-compatible pool is injected so tests can use a local PostgreSQL engine.
// No schema creation, provider provisioning, or DDL occurs on request paths.
export function postgresLogStore(pool) {
  const context = new AsyncLocalStorage();
  const query = (sql, params) => (context.getStore() || pool).query(sql, params);
  const get = async (kind, owner, id, lock = false) => (await query(`SELECT value FROM travel_quick_log.records WHERE kind=$1 AND owner=$2 AND id=$3${lock ? ' FOR UPDATE' : ''}`, [kind, owner, id])).rows[0]?.value || null;
  const put = async (kind, owner, id, value, bytes = null) => query('INSERT INTO travel_quick_log.records(kind,owner,id,value,bytes) VALUES($1,$2,$3,$4::jsonb,$5) ON CONFLICT(kind,owner,id) DO UPDATE SET value=EXCLUDED.value,bytes=COALESCE(EXCLUDED.bytes,travel_quick_log.records.bytes)', [kind, owner, id, JSON.stringify(value), bytes]);
  const list = async (kind, owner) => (await query('SELECT value FROM travel_quick_log.records WHERE kind=$1 AND owner=$2 ORDER BY id COLLATE "C"', [kind, owner])).rows.map(row => row.value);
  const transaction = async fn => {
    if (context.getStore()) return fn();
    const client = await pool.connect();
    try { await client.query('BEGIN'); const result = await context.run(client, fn); await client.query('COMMIT'); return result; }
    catch (error) { try { await client.query('ROLLBACK'); } catch { /* Preserve original error without connection details. */ } throw error; }
    finally { client.release(); }
  };
  const capture = async (owner, id) => {
    const row = await get('capture', owner, id);
    if (!row || row.deletedAt) return null;
    const result = { ...row }; delete result.initialHash;
    return { ...result, attachments: await Promise.all(row.attachmentIds.map(async id => await get('attachment', owner, id) || { attachmentId: id, uploadState: 'pending' })) };
  };
  return {
    asynchronous: true, get, put, list, transaction, capture,
    async batch(entries) { return transaction(async () => { for (const e of entries) await put(e.kind, e.owner, e.id, e.value); }); },
    async claimOperation(owner, seed, now, leaseMs) {
      return transaction(async () => {
        await query('INSERT INTO travel_quick_log.records(kind,owner,id,value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(kind,owner,id) DO NOTHING', ['operation', owner, seed.operationId, JSON.stringify({ state: 'new' })]);
        const row = claimLogOperation(await get('operation', owner, seed.operationId, true), seed, now, leaseMs);
        await put('operation', owner, seed.operationId, row); return row;
      });
    },
    async finishOperation(owner, entry, mapping = null) {
      return transaction(async () => {
        const current = await get('operation', owner, entry.operationId, true);
        if (current?.claimToken !== entry.claimToken || current.state !== 'running') throw logError('operation_lease_lost', 409);
        if (mapping) await put('mapping', owner, mapping.key, { id: mapping.id });
        await put('operation', owner, entry.operationId, entry); return entry;
      });
    },
    async initAttachment(owner, item) {
      return transaction(async () => {
        await query('INSERT INTO travel_quick_log.records(kind,owner,id,value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(kind,owner,id) DO NOTHING', ['attachment', owner, item.attachmentId, JSON.stringify(item)]);
        const old = await get('attachment', owner, item.attachmentId, true);
        if (['captureId', 'sha256', 'byteSize', 'mimeType'].some(k => old[k] !== item[k])) throw logError('attachment_conflict', 409);
        return old;
      });
    },
    async stageAttachment(owner, id, expected, bytes) {
      return transaction(async () => {
        const item = await get('attachment', owner, id, true);
        if (!item || ['captureId', 'sha256', 'byteSize', 'mimeType'].some(k => item[k] !== expected[k])) throw logError('attachment_conflict', 409);
        if (item.uploadState !== 'complete') await put('attachment', owner, id, { ...item, uploadState: 'staged' }, bytes);
      });
    },
    async completeAttachment(owner, id) {
      return transaction(async () => {
        const item = await get('attachment', owner, id, true);
        const row = (await query('SELECT bytes IS NOT NULL AS present FROM travel_quick_log.records WHERE kind=$1 AND owner=$2 AND id=$3', ['attachment', owner, id])).rows[0];
        if (!item || !row?.present) throw logError('attachment_missing', 409);
        await put('attachment', owner, id, { ...item, uploadState: 'complete' });
      });
    },
    async ready() {
      try {
        const rows = (await query('SELECT version FROM travel_quick_log.schema_migrations ORDER BY version')).rows;
        if (rows.length !== 1 || rows[0].version !== 1) throw Error();
      } catch { throw logError('travel_log_schema_required', 503); }
    },
    async create(owner, payload) {
      return transaction(async () => {
        const hash = digest(payload), now = new Date().toISOString();
        const row = { ...payload, ownerId: owner, receivedAtUtc: now, createdAt: now, updatedAt: now, transportState: 'server_saved', reviewState: 'needs_review', applyState: 'not_started', revision: 1, fieldEvidence: {}, targets: [], initialHash: hash };
        const inserted = await query('INSERT INTO travel_quick_log.records(kind,owner,id,value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(kind,owner,id) DO NOTHING RETURNING id', ['capture', owner, payload.captureId, JSON.stringify(row)]);
        if (!inserted.rows.length) {
          const old = await get('capture', owner, payload.captureId, true);
          if (!old || old.initialHash !== hash || old.deletedAt) throw logError('idempotency_conflict', 409);
          return { row: await capture(owner, payload.captureId), duplicate: true };
        }
        return { row: await capture(owner, payload.captureId), duplicate: false };
      });
    },
    async patch(owner, id, revision, change) {
      return transaction(async () => {
        const row = await get('capture', owner, id, true);
        if (!row || row.deletedAt) throw logError('not_found', 404);
        if (row.revision !== revision) throw logError('revision_conflict', 409);
        await put('history', owner, `${id}:${revision}`, row);
        await put('capture', owner, id, { ...row, ...change, revision: revision + 1, updatedAt: new Date().toISOString() });
        return capture(owner, id);
      });
    },
    async bytes(owner, id) { const row = (await query('SELECT bytes FROM travel_quick_log.records WHERE kind=$1 AND owner=$2 AND id=$3', ['attachment', owner, id])).rows[0]; return row?.bytes ? Buffer.from(row.bytes) : null; },
    async rate(key, limit, now = Date.now()) {
      return transaction(async () => {
        await query('INSERT INTO travel_quick_log.records(kind,owner,id,value) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT(kind,owner,id) DO NOTHING', ['rate', '', key, JSON.stringify({ count: 0, until: now + 15 * 60_000 })]);
        const old = await get('rate', '', key, true), row = old?.until > now ? old : { count: 0, until: now + 15 * 60_000 };
        if (row.count >= limit) return false;
        await put('rate', '', key, { ...row, count: row.count + 1 }); return true;
      });
    },
    close: () => pool.end(),
  };
}

export function logPostgresOptions(env) {
  if (env.TRAVEL_LOG_STORE !== 'postgres' || env.TRAVEL_LOG_POSTGRES_APPROVED !== 'true' || !env.TRAVEL_LOG_DATABASE_URL) return null;
  try {
    const url = new URL(env.TRAVEL_LOG_DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || !url.password || !url.pathname.slice(1)) return null;
    // URL SSL flags must never override certificate verification in node-postgres.
    for (const key of [...url.searchParams.keys()]) if (/^ssl|uselibpqcompat/i.test(key)) url.searchParams.delete(key);
    return { connectionString: url.href, ssl: { rejectUnauthorized: true }, max: 2, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000, statement_timeout: 10000, idle_in_transaction_session_timeout: 10000, allowExitOnIdle: true };
  } catch { return null; }
}
const stores = new Map();
export async function configuredPostgresLogStore(env) {
  const options = logPostgresOptions(env); if (!options) return null;
  const key = digest(options.connectionString);
  if (!stores.has(key)) {
    const { Pool } = await import('pg'); const pool = new Pool(options);
    pool.on('error', () => {}); // Never log connection URLs or driver exception text.
    stores.set(key, postgresLogStore(pool));
  }
  return stores.get(key);
}
