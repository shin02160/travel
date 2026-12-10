// Local synthetic QA only. No production credentials, Notion access, or outbound writes.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { handleTravelLog } from '../server/travel-log.js';
import { sqliteLogStore } from '../server/travel-log-store.js';
const root = resolve('.playwright-cli/quick-log-dist');
async function createStore() {
  if (!process.argv.includes('--postgres')) return sqliteLogStore();
  const { PGlite } = await import('@electric-sql/pglite');
  const { postgresLogStore } = await import('../server/travel-log-postgres.js');
  const { serialPostgresTestPool } = await import('./travel-log-test-pool.mjs');
  const engine = new PGlite();
  await engine.exec(await readFile(new URL('../migrations/travel-quick-log/001_records.sql', import.meta.url), 'utf8'));
  return postgresLogStore(serialPostgresTestPool(engine));
}
let store = await createStore();
const trip = '00000000-0000-4000-8000-000000000001', completed = '00000000-0000-4000-8000-000000000002';
const salt = randomBytes(16), password = 'Synthetic QA Password Only';
const config = { TRAVEL_LOG_ENABLED: 'true', TRAVEL_LOG_OWNER_ID: '00000000-0000-4000-8000-000000000099', TRAVEL_LOG_OWNER_TRIPS: JSON.stringify([trip, completed]), TRAVEL_LOG_OWNER_PASSWORD_HASH: `${salt.toString('base64url')}:${scryptSync(password, salt, 64).toString('base64url')}` };
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
const trips = [ { id: trip, title: '현장 기록 합성 QA 여행', calendarZone: 'Asia/Seoul', fields: { 상태: '여행중', 여행기간: today, 여행지: 'QA 도시' } },
  { id: completed, title: '종료된 합성 QA 여행', calendarZone: 'Asia/Seoul', fields: { 상태: '완료', 여행기간: '2026-12-05 ~ 2026-12-08', 여행지: 'QA 도시' } } ];
const server = createServer(async (req, res) => {
  try {
    if (req.url === '/__qa/info') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ synthetic: true, adapter: process.argv.includes('--postgres') ? 'local PostgreSQL engine (PGlite)' : 'SQLite memory' })); }
    if (req.url === '/__qa/reset' && req.method === 'POST' && req.headers['x-qa-test'] === 'quick-log') { await store.close(); store = await createStore(); return res.end('synthetic reset'); }
    if (req.url.startsWith('/api/travel-log/')) return handleTravelLog(req, res, config, { store });
    if (req.url === '/api/trips') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ trips })); }
    // Expose only these two source modules for native browser crypto/IndexedDB recovery QA.
    if (['/__qa/vault-module', '/__qa/model-module'].includes(req.url)) {
      const path = req.url === '/__qa/vault-module' ? 'src/quickLogVault.js' : 'src/quickLogModel.js';
      const source = (await readFile(resolve(path), 'utf8')).replace("'./quickLogModel.js'", "'/__qa/model-module'");
      res.setHeader('Content-Type', 'application/javascript'); res.setHeader('Cache-Control', 'no-store'); return res.end(source);
    }
    if (req.url.startsWith('/api/')) { res.statusCode = 401; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ error: 'trip_pin_required' })); }
    const url = new URL(req.url, 'http://localhost'), path = resolve(root, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
    if (!path.startsWith(root + '/') && !path.startsWith(root + '\\')) { res.statusCode = 403; return res.end(); }
    const bytes = await readFile(path);
    res.setHeader('Content-Type', { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' }[extname(path)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store'); res.end(bytes);
  } catch { res.statusCode = 404; res.end(); }
});
server.listen(5197, '127.0.0.1', () => console.log(`Synthetic Quick Log QA (${process.argv.includes('--postgres') ? 'local PostgreSQL engine' : 'SQLite'}) on http://127.0.0.1:5197`));
const close = () => server.close(async () => { await store.close(); process.exit(0); });
process.on('SIGINT', close); process.on('SIGTERM', close);
