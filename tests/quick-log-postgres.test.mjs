import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, randomBytes, scryptSync } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { postgresLogStore, logPostgresOptions } from '../server/travel-log-postgres.js';
import { configuredLogStore, digest } from '../server/travel-log-store.js';
import { handleTravelLog } from '../server/travel-log.js';
import { newCapture } from '../src/quickLogModel.js';
import { applyLogPlan } from '../server/travel-log-sync.js';
import { logDatabaseAction } from '../scripts/travel-log-db.mjs';
import { serialPostgresTestPool as localPool } from '../scripts/travel-log-test-pool.mjs';

const migration = await readFile(new URL('../migrations/travel-quick-log/001_records.sql', import.meta.url), 'utf8');
// PGlite has one connection. Serialize checkout, but execute actual PostgreSQL SQL,
// transactions, JSONB, BYTEA, constraints and FOR UPDATE without a hosted service.
const row = (trip = randomUUID()) => newCapture({ type: 'receipt', tripId: trip, rawText: '합성 PostgreSQL 기록' }, new Date('2026-12-10T01:00:00Z'), 'Asia/Seoul');
function api(store, owner, trip) {
  const password = randomBytes(20).toString('base64url'), salt = randomBytes(16);
  const env = { VERCEL: '1', TRAVEL_LOG_ENABLED: 'true', TRAVEL_LOG_OWNER_ID: owner, TRAVEL_LOG_OWNER_TRIPS: JSON.stringify([trip]), TRAVEL_LOG_OWNER_PASSWORD_HASH: `${salt.toString('base64url')}:${scryptSync(password, salt, 64).toString('base64url')}` };
  const call = async (path, { method = 'GET', body, cookie, token, headers = {} } = {}) => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(bytes) { this.raw = bytes; if (this.headers['Content-Type']?.includes('json')) this.data = JSON.parse(bytes); } };
    await handleTravelLog({ url: `/api/travel-log/${path}`, method, body, headers: { host: 'example.test', origin: 'https://example.test', 'content-type': 'application/json', ...(cookie && { cookie }), ...(token && { authorization: `Bearer ${token}` }), ...headers }, socket: {} }, res, env, { store, behindVercel: true });
    return res;
  };
  return { call, login: () => call('session', { method: 'POST', body: { password } }) };
}
test('PostgreSQL local engine: schema, atomic records, auth, private originals and operation leases', async t => {
  const engine = new PGlite(), store = postgresLogStore(localPool(engine)); t.after(() => store.close());
  await assert.rejects(store.ready(), { code: 'travel_log_schema_required' });
  assert.equal((await engine.query("SELECT to_regclass('travel_quick_log.records') AS table_name")).rows[0].table_name, null);
  await engine.exec(migration); await engine.exec(migration); await store.ready();
  await t.test('parallel retries create one immutable original; revision conflicts keep history and owner isolation', async () => {
    const owner = randomUUID(), payload = row();
    const results = await Promise.all(Array.from({ length: 8 }, () => store.create(owner, payload)));
    assert.equal(results.filter(r => !r.duplicate).length, 1);
    await assert.rejects(store.create(owner, { ...payload, rawText: '다른 원문' }), { code: 'idempotency_conflict' });
    const edits = await Promise.allSettled([store.patch(owner, payload.captureId, 1, { rawText: '정정A' }), store.patch(owner, payload.captureId, 1, { rawText: '정정B' })]);
    assert.equal(edits.filter(e => e.status === 'fulfilled').length, 1);
    assert.equal((await store.list('history', owner)).length, 1);
    assert.equal(await store.capture(randomUUID(), payload.captureId), null);
    assert.equal((await store.list('capture', owner)).length, 1);
    assert.ok(!(await store.capture(owner, payload.captureId)).initialHash);
  });
  await t.test('transaction rollback and concurrent rate limiter do not partially commit', async () => {
    const owner = randomUUID(), id = randomUUID();
    await assert.rejects(store.transaction(async () => { await store.put('test', owner, id, { marker: 'rollback' }); throw Error('synthetic failure'); }));
    assert.equal(await store.get('test', owner, id), null);
    const key = randomUUID(), results = await Promise.all(Array.from({ length: 10 }, () => store.rate(key, 3, 1000)));
    assert.equal(results.filter(Boolean).length, 3); assert.equal(await store.rate(key, 3, 1000 + 15 * 60000), true);
    await store.put('test', owner, "'); DELETE FROM travel_quick_log.records; --", { safe: true });
    assert.equal((await store.list('test', owner)).length, 1);
  });
  await t.test('owner cookie and collect-only token run through async API; upload remains private and complete is monotonic', async () => {
    const owner = randomUUID(), trip = randomUUID(), h = api(store, owner, trip);
    const logged = await h.login(), cookie = logged.headers['Set-Cookie'].split(';')[0];
    assert.ok(logged.headers['Set-Cookie'].includes('Secure;')); assert.ok(logged.headers['Set-Cookie'].includes('HttpOnly;'));
    const device = (await h.call('devices', { cookie, method: 'POST', body: { label: 'Synthetic iPhone', trips: [trip] } })).data;
    assert.ok(device.token); assert.equal((await h.call('inbox', { token: device.token })).statusCode, 403);
    const payload = row(trip), attachmentId = randomUUID(); payload.attachmentIds = [attachmentId];
    assert.equal((await h.call('captures', { token: device.token, method: 'POST', body: payload, headers: { 'idempotency-key': payload.captureId } })).statusCode, 201);
    assert.equal((await h.call(`captures/${payload.captureId}`, { cookie: 'travel_trip_session=anything' })).statusCode, 401);
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const metadata = { captureId: payload.captureId, attachmentId, byteSize: bytes.length, mimeType: 'image/png', sha256: digest(bytes), originalName: 'synthetic.png' };
    assert.equal((await h.call('uploads/init', { token: device.token, method: 'POST', body: metadata })).statusCode, 200);
    assert.equal((await h.call('uploads/complete', { token: device.token, method: 'POST', body: metadata })).statusCode, 409);
    assert.equal((await h.call(`uploads/${attachmentId}`, { token: device.token, method: 'PUT', body: bytes, headers: { 'content-type': 'image/png' } })).statusCode, 200);
    assert.equal((await h.call('uploads/complete', { token: device.token, method: 'POST', body: metadata })).statusCode, 200);
    await h.call(`uploads/${attachmentId}`, { token: device.token, method: 'PUT', body: bytes, headers: { 'content-type': 'image/png' } });
    assert.equal((await store.get('attachment', owner, attachmentId)).uploadState, 'complete');
    assert.equal(await store.bytes(randomUUID(), attachmentId), null);
    assert.deepEqual((await h.call(`uploads/${attachmentId}`, { cookie })).raw, bytes);
    assert.equal((await h.call(`uploads/${attachmentId}`, { token: device.token })).statusCode, 403);
    assert.equal((await h.call('inbox', { cookie })).data.items.length, 1);
    await h.call(`devices/${device.id}`, { cookie, method: 'DELETE' });
    assert.equal((await h.call('captures', { token: device.token, method: 'POST', body: payload, headers: { 'idempotency-key': payload.captureId } })).statusCode, 401);
    const originalList = store.list;
    store.list = async (kind, requestedOwner) => {
      const result = await originalList(kind, requestedOwner);
      if (kind === 'capture' && requestedOwner === owner) await store.patch(owner, payload.captureId, 1, { deletedAt: '2026-12-10T02:00:00Z' });
      return result;
    };
    try { const archivedDuringRead = await h.call('inbox', { cookie }); assert.equal(archivedDuringRead.statusCode, 200); assert.deepEqual(archivedDuringRead.data.items, []); }
    finally { store.list = originalList; }
    const failed = api({ ready: async () => { throw Error('postgres://secret:password@private.invalid/db'); } }, randomUUID(), trip);
    const unavailable = await failed.call('session');
    assert.equal(unavailable.statusCode, 503); assert.equal(unavailable.data.error, 'travel_log_unavailable'); assert.ok(!unavailable.raw.includes('password'));
  });
  await t.test('conflicting upload init cannot replace verified bytes or attachment metadata', async () => {
    const owner = randomUUID(), payload = row(), attachmentId = randomUUID();
    const metadata = { captureId: payload.captureId, attachmentId, byteSize: 1, mimeType: 'image/png', sha256: digest(Buffer.from('a')), uploadState: 'pending' };
    const results = await Promise.allSettled([store.initAttachment(owner, metadata), store.initAttachment(owner, { ...metadata, sha256: digest(Buffer.from('b')) })]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((await store.get('attachment', owner, attachmentId)).sha256, metadata.sha256);
    await assert.rejects(store.put('attachment', owner, attachmentId, metadata, Buffer.alloc(3145729)));
    assert.equal(await store.bytes(owner, attachmentId), null);
  });
  await t.test('uncertain remote response reconciles once and stale worker cannot overwrite a new lease', async () => {
    const owner = randomUUID(), payload = { ...row(), reviewState: 'approved', revision: 1 }, plan = { target: 'schedule', sourceKey: '', intent: 'create', state: 'ready_for_adapter' }; plan.sourceKey = `TQL:${payload.captureId}:schedule`;
    let created = 0, found = [];
    const adapter = { find: async () => found, verify: async () => true, apply: async () => { created++; found = [{ id: randomUUID() }]; throw Error('synthetic response loss'); } };
    assert.equal((await applyLogPlan(store, owner, payload, plan, adapter)).state, 'reconcile_required');
    assert.equal((await applyLogPlan(store, owner, payload, plan, adapter)).state, 'verified'); assert.equal(created, 1);
    const seed = { operationId: randomUUID(), claimToken: randomUUID() }, first = await store.claimOperation(owner, seed, 100, 50);
    const second = await store.claimOperation(owner, { ...seed, claimToken: randomUUID() }, 151, 50);
    assert.equal(second.mode, 'reconcile');
    await assert.rejects(store.finishOperation(owner, { ...first, state: 'verified' }), { code: 'operation_lease_lost' });
    assert.equal((await store.get('operation', owner, seed.operationId)).claimToken, second.claimToken);
  });
});
test('PostgreSQL data survives local engine reopen; no hosted database used', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'travel-log-postgres-')); t.after(() => rm(dir, { recursive: true, force: true }));
  const owner = randomUUID(), payload = row(); let engine = new PGlite(dir);
  await engine.exec(migration); let store = postgresLogStore(localPool(engine)); await store.create(owner, payload); await store.close();
  engine = new PGlite(dir); store = postgresLogStore(localPool(engine));
  try { await store.ready(); assert.equal((await store.capture(owner, payload.captureId)).rawText, payload.rawText); assert.equal((await store.create(owner, payload)).duplicate, true); } finally { await store.close(); }
});
test('production database gate and TLS verification fail closed without connecting', async () => {
  assert.equal(await configuredLogStore({ VERCEL: '1', TRAVEL_LOG_STORE: 'sqlite', TRAVEL_LOG_LOCAL_SANDBOX: 'true' }), null);
  assert.equal(await configuredLogStore({ VERCEL: '1', TRAVEL_LOG_STORE: 'postgres', TRAVEL_LOG_DATABASE_URL: 'postgres://x:y@example.invalid/db' }), null);
  const options = logPostgresOptions({ TRAVEL_LOG_STORE: 'postgres', TRAVEL_LOG_POSTGRES_APPROVED: 'true', TRAVEL_LOG_DATABASE_URL: 'postgres://synthetic:unused@example.invalid/db?sslmode=disable&sslrootcert=bad' });
  assert.equal(options.ssl.rejectUnauthorized, true); assert.equal(new URL(options.connectionString).searchParams.has('sslmode'), false);
  assert.equal(logPostgresOptions({ TRAVEL_LOG_STORE: 'postgres', TRAVEL_LOG_POSTGRES_APPROVED: 'true', TRAVEL_LOG_DATABASE_URL: 'https://invalid.test/db' }), null);
  assert.equal(logDatabaseAction([], {}), 'plan');
  assert.throws(() => logDatabaseAction(['--check'], {}));
  assert.throws(() => logDatabaseAction(['--apply', '--confirm=quick-log-schema-v1'], { TRAVEL_LOG_POSTGRES_APPROVED: 'true', TRAVEL_LOG_DATABASE_URL: 'postgres://x:y@example.invalid/db' }));
  assert.throws(() => logDatabaseAction(['--apply'], {}));
});
