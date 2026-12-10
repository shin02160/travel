export const LOG_TYPES = { arrival: '장소 도착', departure: '장소 출발', meal_start: '식사 시작', meal_end: '식사 종료', shopping: '쇼핑', receipt: '영수증 촬영', photo: '사진 기록', voice: '음성 메모', memo: '한 줄 메모' };
export const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const MAX_ATTACHMENTS = 8;
export const CAPTURE_FIELDS = ['captureId', 'tripId', 'source', 'type', 'capturedAtUtc', 'occurredAtUtc', 'occurredEndAtUtc', 'localDate', 'timeZone', 'offsetMinutes', 'timePrecision', 'timeEvidence', 'place', 'rawText', 'transcript', 'attachmentIds', 'mealSessionId', 'visitSessionId'];
export const capturePayload = row => Object.fromEntries(Object.entries(row).filter(([key]) => CAPTURE_FIELDS.includes(key)));
export const canonicalCapture = row => JSON.stringify(row, (_, value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
export const LOG_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav'];
export function logError(code, status = 400) { const error = new Error(code); error.code = code; error.status = status; return error; }
export const validLogZone = zone => { try { return typeof zone === 'string' && zone.length < 80 && Boolean(new Intl.DateTimeFormat('en', { timeZone: zone })); } catch { return false; } };
export const validLogDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const instant = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && validLogDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
export function localLogTime(stamp, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(stamp)).map(p => [p.type, p.value]));
  const localDate = `${parts.year}-${parts.month}-${parts.day}`;
  const wall = `${localDate}T${parts.hour}:${parts.minute}:${parts.second}`;
  return { localDate, wall, offsetMinutes: Math.round((Date.parse(`${wall}Z`) - Math.floor(Date.parse(stamp) / 1000) * 1000) / 60000) };
}
export function resolveLogWallTime(value, zone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !validLogDate(value.slice(0, 10)) || !validLogZone(zone)) return [];
  const center = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(center)) return [];
  const offsets = new Set([-48, -24, 0, 24, 48].map(h => localLogTime(new Date(center + h * 3600000).toISOString(), zone).offsetMinutes));
  return [...offsets].map(offset => new Date(center - offset * 60000).toISOString()).filter(stamp => localLogTime(stamp, zone).wall.slice(0, 16) === value).sort();
}
export function newCapture({ type, tripId = null, rawText = '', place = null, mealSessionId = null, pastDate = null }, now = new Date(), zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const stamp = now.toISOString();
  const local = localLogTime(stamp, zone);
  return { captureId: crypto.randomUUID(), tripId, source: 'web', type, capturedAtUtc: stamp, occurredAtUtc: pastDate ? null : stamp,
    localDate: pastDate || local.localDate, timeZone: zone, offsetMinutes: local.offsetMinutes, timePrecision: pastDate ? 'date_only' : 'exact',
    timeEvidence: pastDate ? 'user' : 'device_capture', place, rawText, transcript: null, attachmentIds: [], mealSessionId,
    visitSessionId: null };
}
export function validateCapture(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw logError('invalid_capture');
  const keys = CAPTURE_FIELDS;
  if (Object.keys(input).some(k => !keys.includes(k)) || !UUID.test(input.captureId) || (input.tripId !== null && !UUID.test(input.tripId))) throw logError('invalid_capture');
  if (!Object.hasOwn(LOG_TYPES, input.type) || !['web', 'ios_shortcut', 'share_sheet', 'import'].includes(input.source) || !instant(input.capturedAtUtc)) throw logError('invalid_capture');
  if (!['exact', 'minute', 'date_only', 'unknown'].includes(input.timePrecision) || !['user', 'device_capture', 'photo_metadata', 'receipt', 'inferred'].includes(input.timeEvidence)) throw logError('invalid_time');
  if (input.occurredAtUtc != null && !instant(input.occurredAtUtc) || input.occurredEndAtUtc != null && !instant(input.occurredEndAtUtc)) throw logError('invalid_time');
  if (['date_only', 'unknown'].includes(input.timePrecision) && (input.occurredAtUtc != null || input.occurredEndAtUtc != null)) throw logError('unknown_time_has_instant');
  if (input.occurredEndAtUtc && (!input.occurredAtUtc || Date.parse(input.occurredEndAtUtc) < Date.parse(input.occurredAtUtc))) throw logError('time_reversed');
  if (!validLogDate(input.localDate) || (input.timeZone !== null && !validLogZone(input.timeZone))) throw logError('invalid_time_zone');
  if (input.timeZone) {
    const local = localLogTime(input.occurredAtUtc || input.capturedAtUtc, input.timeZone);
    if (input.offsetMinutes !== local.offsetMinutes || (!['date_only', 'unknown'].includes(input.timePrecision) && input.localDate !== local.localDate)) throw logError('time_zone_mismatch');
  } else if (input.offsetMinutes !== null) throw logError('unknown_offset');
  for (const name of ['rawText', 'transcript']) if (input[name] != null && (typeof input[name] !== 'string' || input[name].length > 10000)) throw logError('text_too_long');
  for (const name of ['mealSessionId', 'visitSessionId']) if (input[name] != null && !UUID.test(input[name])) throw logError('invalid_session');
  if (!Array.isArray(input.attachmentIds) || input.attachmentIds.length > MAX_ATTACHMENTS || input.attachmentIds.some(id => !UUID.test(id)) || new Set(input.attachmentIds).size !== input.attachmentIds.length) throw logError('invalid_attachments');
  if (input.place !== null) {
    const p = input.place;
    if (!p || typeof p !== 'object' || Object.keys(p).some(k => !['name', 'latitude', 'longitude', 'accuracy', 'evidence'].includes(k)) || typeof p.name !== 'string' || p.name.length > 500) throw logError('invalid_place');
    if (p.latitude != null && (!Number.isFinite(p.latitude) || Math.abs(p.latitude) > 90) || p.longitude != null && (!Number.isFinite(p.longitude) || Math.abs(p.longitude) > 180) || (p.latitude != null) !== (p.longitude != null)) throw logError('invalid_coordinates');
    if (p.latitude != null && (p.evidence !== 'user_consent' || !Number.isFinite(p.accuracy) || p.accuracy < 0)) throw logError('location_consent_required');
  }
  const result = structuredClone(input);
  for (const key of ['capturedAtUtc', 'occurredAtUtc', 'occurredEndAtUtc']) if (result[key]) result[key] = new Date(result[key]).toISOString();
  return result;
}
export function mealSessions(rows, tripId) {
  const sessions = new Map();
  for (const row of rows.filter(r => r.tripId === tripId && r.mealSessionId).sort(compareCaptures)) {
    const group = sessions.get(row.mealSessionId) ?? { id: row.mealSessionId, starts: [], ends: [] };
    if (row.type === 'meal_start') group.starts.push(row);
    if (row.type === 'meal_end') group.ends.push(row);
    sessions.set(group.id, group);
  }
  return [...sessions.values()].map(g => {
    const start = g.starts[0]?.occurredAtUtc, end = g.ends[0]?.occurredAtUtc;
    const conflict = g.starts.length > 1 || g.ends.length > 1 || Boolean(start && end && Date.parse(end) < Date.parse(start));
    return { ...g, open: g.starts.length === 1 && !g.ends.length, conflict, missingStart: !g.starts.length,
      elapsedMinutes: !conflict && start && end ? (Date.parse(end) - Date.parse(start)) / 60000 : null };
  });
}
export function compareCaptures(a, b) { return (a.occurredAtUtc === null) - (b.occurredAtUtc === null) || String(a.occurredAtUtc ?? a.localDate).localeCompare(String(b.occurredAtUtc ?? b.localDate)) || a.captureId.localeCompare(b.captureId); }
export function selectActiveTrip(trips, now = new Date()) {
  const matches = trips.filter(t => {
    if (!['진행중', '여행중'].includes(t.fields?.상태) || !validLogZone(t.calendarZone)) return false;
    const day = localLogTime(now.toISOString(), t.calendarZone).localDate;
    const [start, end = start] = t.fields.여행기간?.split(' ~ ') ?? [];
    return start && start <= day && end >= day;
  });
  return matches.length === 1 ? matches[0].id : null;
}
export function captureLabel(row) {
  if (row.timePrecision === 'date_only') return `${row.localDate} · 시간 미정`;
  if (!row.occurredAtUtc) return `${row.localDate} · 실제 시각 미확인`;
  return `${row.timeZone ? localLogTime(row.occurredAtUtc, row.timeZone).wall.replace('T', ' ').slice(0, 16) : row.occurredAtUtc} · ${row.timeZone || '시간대 미확인'}`;
}
export function dailyReview(rows, tripId, date) {
  const items = rows.filter(r => r.tripId === tripId && r.localDate === date);
  return { openMeals: mealSessions(rows, tripId).filter(g => g.open && g.starts[0].localDate <= date),
    unresolved: items.filter(r => !r.place?.name || r.timePrecision === 'unknown'),
    pendingAttachments: items.filter(r => r.attachmentIds.some(id => !r.attachments?.some(a => a.attachmentId === id && a.uploadState === 'complete'))),
    unappliedReceipts: items.filter(r => r.type === 'receipt' && r.applyState !== 'applied') };
}
