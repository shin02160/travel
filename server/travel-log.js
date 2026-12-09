import { configuredLogStore, digest } from './travel-log-store.js';
import { authenticateLog, logConfiguration, logOrigin, OWNER_COOKIE, passwordMatches, requireLogTrip, secretToken } from './travel-log-auth.js';
import { dailyReview, logError, validateCapture, capturePayload, UUID, LOG_MIMES, MAX_ATTACHMENT_BYTES } from '../src/quickLogModel.js';
import { planLogTargets, duplicateLogCandidates } from '../src/quickLogIntegration.js';

async function bodyBytes(req, limit) {
  if (req.body !== undefined) {
    const bytes = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
    if (bytes.length > limit) throw logError('body_too_large', 413);
    return bytes;
  }
  const chunks = []; let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) { req.resume(); throw logError('body_too_large', 413); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function jsonBody(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw logError('expected_json', 415);
  try {
    const value = JSON.parse((await bodyBytes(req, 64 * 1024)).toString());
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw logError('invalid_json');
    return value;
  } catch (error) { if (error.code) throw error; throw logError('invalid_json'); }
}
const publicDevice = ({ id, label, trips, expiresAt, revoked }) => ({ id, label, trips, expiresAt, revoked });
function fileMatches(bytes, mime) {
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/webp') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (['image/heic', 'image/heif', 'audio/mp4'].includes(mime)) return bytes.toString('ascii', 4, 8) === 'ftyp' && (mime === 'audio/mp4' ? /M4A |mp42|isom/.test(bytes.toString('ascii', 8, 24)) : /heic|heix|mif1|hevc/.test(bytes.toString('ascii', 8, 24)));
  if (mime === 'audio/wav') return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE';
  if (mime === 'audio/ogg') return bytes.toString('ascii', 0, 4) === 'OggS';
  if (mime === 'audio/webm') return bytes.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]));
  return false;
}
export async function handleTravelLog(req, res, env = process.env, { store: suppliedStore, behindVercel = false } = {}) {
  const send = (status, value) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(value));
  };
  res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (env.TRAVEL_LOG_ENABLED !== 'true') return send(503, { error: 'travel_log_disabled' });
    const config = logConfiguration(env), store = suppliedStore ?? configuredLogStore(env);
    if (!config || !store) return send(503, { error: 'travel_log_setup_required' });
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname === '/api/travel-log' ? url.searchParams.get('logPath') || '' : url.pathname.replace(/^\/api\/travel-log\/?/, '');
    if (!/^[\w/-]*$/.test(path)) throw logError('invalid_path');
    const cookie = (value, age) => res.setHeader('Set-Cookie', `${OWNER_COOKIE}=${value}; Path=/api/travel-log; HttpOnly; SameSite=Strict; ${behindVercel || req.socket?.encrypted ? 'Secure; ' : ''}Max-Age=${age}`);
    if (path === 'session' && req.method === 'POST') {
      logOrigin(req, behindVercel);
      const address = behindVercel ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
      if (!store.rate(digest(String(address || 'unknown')), 5)) throw logError('login_rate_limited', 429);
      const data = await jsonBody(req);
      if (!passwordMatches(data.password, env.TRAVEL_LOG_OWNER_PASSWORD_HASH)) throw logError('owner_required', 401);
      const token = secretToken(), expiresAt = Date.now() + 30 * 60_000;
      store.put('session', config.ownerId, digest(token), { expiresAt, authVersion: config.authVersion }); cookie(token, 1800);
      return send(200, { ownerId: config.ownerId, trips: config.trips, expiresAt, sandbox: !env.VERCEL });
    }
    const identity = authenticateLog(req, store, config);
    const mutation = !['GET', 'HEAD'].includes(req.method);
    if (mutation && !identity.device) logOrigin(req, behindVercel);
    const captureOnly = path === 'captures' && req.method === 'POST' || ['uploads/init', 'uploads/complete'].includes(path) && req.method === 'POST' || /^uploads\/[\da-f-]+$/.test(path) && req.method === 'PUT';
    if (identity.device && !captureOnly) throw logError('capture_only_token', 403);
    const ownedCapture = id => {
      const row = store.capture(identity.ownerId, id);
      if (!row) throw logError('not_found', 404);
      requireLogTrip(identity, row.tripId);
      return row;
    };
    if (path === 'session' && req.method === 'GET') return send(200, { ownerId: identity.ownerId, trips: identity.trips, sandbox: !env.VERCEL, integrations: { notion: false, mealNote: false, placeNotes: false, ai: false } });
    if (path === 'session' && req.method === 'DELETE') { store.put('session', identity.ownerId, identity.sessionHash, { expiresAt: 0 }); cookie('', 0); return send(200, { signedOut: true }); }
    if (path === 'devices' && req.method === 'POST') {
      const data = await jsonBody(req);
      if (!Array.isArray(data.trips) || data.trips.some(id => !identity.trips.includes(id)) || typeof data.label !== 'string' || !data.label.trim() || data.label.length > 100) throw logError('invalid_device');
      const token = secretToken(), device = { id: crypto.randomUUID(), label: data.label, trips: [...new Set(data.trips)], expiresAt: Date.now() + 30 * 86400_000, revoked: false };
      store.put('device', identity.ownerId, digest(token), device);
      store.put('device-key', identity.ownerId, device.id, { id: device.id, hash: digest(token) });
      return send(201, { ...publicDevice(device), token });
    }
    if (path === 'devices' && req.method === 'GET') return send(200, { devices: store.list('device', identity.ownerId).map(publicDevice) });
    if (/^devices\/[\da-f-]+$/.test(path) && req.method === 'DELETE') {
      const id = path.split('/')[1];
      const devices = store.list('device', identity.ownerId), hashes = devices.filter(d => d.id === id);
      if (!hashes.length) throw logError('not_found', 404);
      // Token hashes are intentionally never returned by list APIs.
      store.transaction(() => { for (const entry of store.list('device-key', identity.ownerId).filter(d => d.id === id)) store.put('device', identity.ownerId, entry.hash, { ...hashes[0], revoked: true }); });
      return send(200, { revoked: true });
    }
    if (path === 'captures' && req.method === 'POST') {
      const payload = validateCapture(await jsonBody(req)); requireLogTrip(identity, payload.tripId);
      if (req.headers['idempotency-key'] !== payload.captureId) throw logError('idempotency_key_required');
      if (!store.rate(`capture:${identity.ownerId}`, 300)) throw logError('capture_rate_limited', 429);
      const result = store.create(identity.ownerId, payload);
      return send(result.duplicate ? 200 : 201, { captureId: payload.captureId, transportState: 'server_saved', duplicate: result.duplicate, revision: result.row.revision, receivedAtUtc: result.row.receivedAtUtc });
    }
    if (path === 'inbox' && req.method === 'GET') {
      const trip = url.searchParams.get('tripId'), cursor = url.searchParams.get('cursor');
      if (trip && !UUID.test(trip) || cursor && !UUID.test(cursor)) throw logError('invalid_filter');
      if (trip) requireLogTrip(identity, trip);
      const rows = store.list('capture', identity.ownerId).filter(r => !r.deletedAt && (r.tripId === null || identity.trips.includes(r.tripId)) && (!trip || r.tripId === trip) && (!cursor || r.captureId > cursor));
      const page = rows.slice(0, 50).map(r => ownedCapture(r.captureId));
      return send(200, { items: page, nextCursor: rows.length > 50 ? page.at(-1).captureId : null });
    }
    if (path === 'daily-review' && req.method === 'GET') {
      const trip = url.searchParams.get('tripId') || null; requireLogTrip(identity, trip);
      const rows = store.list('capture', identity.ownerId).filter(r => !r.deletedAt && r.tripId === trip).map(r => ownedCapture(r.captureId));
      return send(200, dailyReview(rows, trip, url.searchParams.get('localDate')));
    }
    if (['uploads/init', 'uploads/complete'].includes(path) && req.method === 'POST') {
      const data = await jsonBody(req), row = ownedCapture(data.captureId);
      if (!UUID.test(data.attachmentId) || !row.attachmentIds.includes(data.attachmentId)) throw logError('attachment_forbidden', 403);
      const old = store.get('attachment', identity.ownerId, data.attachmentId);
      if (path.endsWith('init')) {
        if (!LOG_MIMES.includes(data.mimeType) || !Number.isInteger(data.byteSize) || data.byteSize <= 0 || data.byteSize > MAX_ATTACHMENT_BYTES || !/^[\da-f]{64}$/.test(data.sha256) || typeof data.originalName !== 'string' || data.originalName.length > 200) throw logError('invalid_file');
        const metadata = { attachmentId: data.attachmentId, captureId: row.captureId, mimeType: data.mimeType, byteSize: data.byteSize, sha256: data.sha256, originalName: data.originalName, uploadState: 'pending' };
        if (old && (old.captureId !== row.captureId || old.sha256 !== data.sha256 || old.byteSize !== data.byteSize || old.mimeType !== data.mimeType)) throw logError('attachment_conflict', 409);
        if (!old) store.put('attachment', identity.ownerId, data.attachmentId, metadata);
        return send(200, { attachmentId: data.attachmentId, uploadState: old?.uploadState || 'pending', uploadPath: `/api/travel-log/uploads/${data.attachmentId}` });
      }
      if (!old || !store.bytes(identity.ownerId, data.attachmentId)) throw logError('attachment_missing', 409);
      store.put('attachment', identity.ownerId, data.attachmentId, { ...old, uploadState: 'complete' });
      return send(200, { attachmentId: data.attachmentId, uploadState: 'complete' });
    }
    if (/^uploads\/[\da-f-]+$/.test(path) && ['PUT', 'GET'].includes(req.method)) {
      const id = path.split('/')[1], item = store.get('attachment', identity.ownerId, id);
      if (!item) throw logError('not_found', 404); ownedCapture(item.captureId);
      if (req.method === 'GET') {
        if (item.uploadState !== 'complete') throw logError('attachment_missing', 409);
        const data = store.bytes(identity.ownerId, id);
        if (!data) throw logError('attachment_missing', 409);
        res.statusCode = 200; res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Content-Disposition', 'attachment; filename="travel-original"'); return res.end(data);
      }
      if (req.headers['content-type'] !== item.mimeType) throw logError('invalid_file', 415);
      const bytes = await bodyBytes(req, MAX_ATTACHMENT_BYTES);
      if (bytes.length !== item.byteSize || digest(bytes) !== item.sha256 || !fileMatches(bytes, item.mimeType)) throw logError('file_verification_failed');
      store.put('attachment', identity.ownerId, id, { ...item, uploadState: 'staged' }, bytes);
      return send(200, { attachmentId: id, uploadState: 'staged' });
    }
    const match = path.match(/^captures\/([\da-f-]+)(?:\/(approve|analyze|retry))?$/);
    if (match && UUID.test(match[1])) {
      const row = ownedCapture(match[1]);
      if (!match[2] && req.method === 'GET') return send(200, row);
      if (!match[2] && req.method === 'PATCH') {
        const data = await jsonBody(req), allowed = ['revision', 'rawText', 'place', 'tripId', 'occurredAtUtc', 'occurredEndAtUtc', 'localDate', 'timeZone', 'offsetMinutes', 'timePrecision', 'timeEvidence', 'reviewState', 'fieldEvidence'];
        if (Object.keys(data).some(k => !allowed.includes(k))) throw logError('invalid_patch');
        if (data.reviewState && !['needs_review', 'deferred', 'rejected'].includes(data.reviewState)) throw logError('invalid_review_state');
        const { revision, fieldEvidence, reviewState, ...change } = data;
        if (fieldEvidence && (typeof fieldEvidence !== 'object' || Array.isArray(fieldEvidence) || Object.entries(fieldEvidence).some(([key, e]) => !['amount', 'currency', 'transactionId', 'paymentChannel', 'fundingMethod', 'financialKind', 'originalCaptureId', 'orderCaptureId', 'paidKrw', 'consumed', 'visitConfirmed', 'placeId', 'mealRecordId', 'visitMode'].includes(key) || !e || !['confirmed', 'estimated', 'unknown'].includes(e.confidenceStatus) || !['user', 'receipt', 'inferred'].includes(e.evidenceType) || !['string', 'boolean', 'number'].includes(typeof e.value) && e.value !== null))) throw logError('invalid_evidence');
        const payload = validateCapture({ ...capturePayload(row), ...change }); requireLogTrip(identity, payload.tripId);
        const evidence = fieldEvidence && Object.fromEntries(Object.entries(fieldEvidence).map(([key, e]) => {
          if (e.sourceAttachmentId && !row.attachments.some(a => a.attachmentId === e.sourceAttachmentId && a.uploadState === 'complete')) throw logError('evidence_forbidden', 403);
          if (e.sourceRecordId && !UUID.test(e.sourceRecordId)) throw logError('invalid_evidence');
          if (key === 'financialKind' && e.value !== null && !['order', 'payment', 'refund', 'transfer'].includes(e.value)) throw logError('invalid_evidence');
          if (['originalCaptureId', 'orderCaptureId'].includes(key) && e.value !== null) {
            const linked = UUID.test(e.value) && store.capture(identity.ownerId, e.value);
            if (!linked || linked.deletedAt || linked.captureId === row.captureId || linked.tripId !== payload.tripId) throw logError('linked_capture_unavailable', 403);
          }
          if (typeof e.value === 'string' && e.value.length > 1000 || typeof e.value === 'number' && !Number.isFinite(e.value)) throw logError('invalid_evidence');
          return [key, { value: e.value, confidenceStatus: e.confidenceStatus, evidenceType: e.evidenceType,
            sourceAttachmentId: e.sourceAttachmentId || null, sourceRecordId: e.sourceRecordId || null,
            reviewedBy: identity.ownerId, reviewedAt: new Date().toISOString() }];
        }));
        return send(200, store.patch(identity.ownerId, row.captureId, revision, { ...Object.fromEntries(Object.keys(change).map(key => [key, payload[key]])), ...(evidence && { fieldEvidence: evidence }), ...(reviewState && { reviewState }) }));
      }
      if (!match[2] && req.method === 'DELETE') {
        const data = await jsonBody(req);
        if (data.confirmCaptureId !== row.captureId) throw logError('delete_confirmation_required');
        store.patch(identity.ownerId, row.captureId, data.revision, { deletedAt: new Date().toISOString() });
        return send(200, { archived: true, finalRecordsChanged: false });
      }
      if (match[2] === 'approve' && req.method === 'POST') {
        const data = await jsonBody(req);
        if (data.revision !== row.revision) throw logError('revision_conflict', 409);
        if (data.dryRun !== true) throw logError('integration_setup_required', 503);
        const existing = store.list('capture', identity.ownerId).filter(r => !r.deletedAt && r.tripId === row.tripId);
        return send(200, { mode: 'dry_run', applied: false, ...planLogTargets(row, data.targets, existing), duplicateCandidates: duplicateLogCandidates(row, existing) });
      }
      if (['analyze', 'retry'].includes(match[2]) && req.method === 'POST') throw logError('integration_setup_required', 503);
    }
    throw logError('method_or_route_unavailable', 405);
  } catch (error) { return send(error.status || 500, { error: error.code || 'travel_log_unavailable' }); }
}
