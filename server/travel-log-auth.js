import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { digest } from './travel-log-store.js';
import { UUID, logError } from '../src/quickLogModel.js';
export const OWNER_COOKIE = 'travel_log_owner';
export function logConfiguration(env) {
  let trips;
  try { trips = JSON.parse(env.TRAVEL_LOG_OWNER_TRIPS || 'null'); } catch { return null; }
  if (!UUID.test(env.TRAVEL_LOG_OWNER_ID) || !Array.isArray(trips) || trips.some(id => !UUID.test(id)) || !/^[A-Za-z0-9_-]{22}:[A-Za-z0-9_-]{86}$/.test(env.TRAVEL_LOG_OWNER_PASSWORD_HASH || '')) return null;
  return { ownerId: env.TRAVEL_LOG_OWNER_ID, trips: [...new Set(trips)], authVersion: digest(env.TRAVEL_LOG_OWNER_PASSWORD_HASH) };
}
export function passwordMatches(password, encoded) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) return false;
  const [salt, hash] = encoded.split(':');
  try { return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'base64url'), 64), Buffer.from(hash, 'base64url')); } catch { return false; }
}
export function logOrigin(req, behindVercel) {
  const origin = `${behindVercel || req.socket?.encrypted ? 'https' : 'http'}://${req.headers?.host}`;
  if (!req.headers?.host || req.headers.origin !== origin) throw logError('origin_mismatch', 403);
}
export async function authenticateLog(req, store, config) {
  const bearer = req.headers?.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
  if (req.headers?.authorization && !bearer) throw logError('invalid_device_token', 401);
  if (bearer) {
    const device = await store.get('device', config.ownerId, digest(bearer));
    if (!device || device.revoked || device.expiresAt <= Date.now()) throw logError('device_expired', 401);
    return { ...config, trips: config.trips.filter(id => device.trips.includes(id)), device: true, deviceId: device.id };
  }
  const token = (req.headers?.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(`${OWNER_COOKIE}=`))?.slice(OWNER_COOKIE.length + 1);
  const session = token && await store.get('session', config.ownerId, digest(token));
  if (!session || session.expiresAt <= Date.now() || session.authVersion !== config.authVersion) throw logError('owner_required', 401);
  return { ...config, device: false, sessionHash: digest(token) };
}
export function requireLogTrip(identity, tripId) {
  if (tripId !== null && !identity.trips.includes(tripId)) throw logError('trip_forbidden', 403);
}
export const secretToken = () => randomBytes(32).toString('base64url');
