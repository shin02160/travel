import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { travelLogShellPlugin } from '../scripts/travel-log-shell-plugin.mjs';

const template = await readFile(new URL('../public/travel-log-sw.js', import.meta.url), 'utf8');
function worker({ fail = false } = {}) {
  const events = {}, stores = new Map([['travel-log-shell-old', new Map()], ['other-app', new Map()]]);
  const cache = name => { if (!stores.has(name)) stores.set(name, new Map()); const entries = stores.get(name); return { addAll: async paths => { if (fail) throw Error('missing chunk'); for (const path of paths) entries.set(path, new Response('chunk')); }, put: async (key, value) => entries.set(key, value), match: async key => entries.get(key)?.clone() }; };
  let online = false;
  vm.runInNewContext(template.replace('const SHELL = null;', `const SHELL = ${JSON.stringify({ version: 'test-build', html: '<html>build-one</html>', assets: ['/assets/app-123.js', '/api/trips', '/private.png', '/assets/a.js?private=1'] })};`), {
    URL, Response, self: { location: { origin: 'https://example.test' }, addEventListener: (name, handler) => { events[name] = handler; }, clients: { claim: async () => {} } },
    caches: { open: async name => cache(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name), match: async (key, opts) => cache(opts.cacheName).match(key) },
    fetch: async () => { if (!online) throw Error('offline'); return new Response('<html>new-build-online</html>'); },
  });
  return { stores, async lifecycle(name) { let job; events[name]({ waitUntil: p => { job = p; } }); await job; },
    async request(path, method = 'GET', mode = 'navigate') { let job; events.fetch({ request: { url: new URL(path, 'https://example.test').href, method, mode }, respondWith: p => { job = p; } }); return job ? (await job).text() : null; }, online: value => { online = value; } };
}
test('TQL-015/041: shell install caches only matching public assets, offline fallback stays one build', async () => {
  const w = worker(); await w.lifecycle('install');
  assert.deepEqual([...w.stores.get('travel-log-shell-test-build').keys()], ['/assets/app-123.js', '/']);
  assert.equal(await w.request('/'), '<html>build-one</html>');
  w.online(true); assert.equal(await w.request('/'), '<html>new-build-online</html>');
  w.online(false); assert.equal(await w.request('/'), '<html>build-one</html>');
  for (const path of ['/api/trips', '/api/travel-log/session', '/private.png', '/?private=1', 'https://other.test/']) assert.equal(await w.request(path), null);
  assert.equal(await w.request('/', 'POST'), null);
  await w.lifecycle('activate'); assert.equal(w.stores.has('travel-log-shell-old'), false); assert.equal(w.stores.has('other-app'), true);
});
test('TQL-015: failed new shell install removes only incomplete cache and retains previous shell', async () => {
  const w = worker({ fail: true }); await assert.rejects(w.lifecycle('install'));
  assert.equal(w.stores.has('travel-log-shell-test-build'), false); assert.equal(w.stores.has('travel-log-shell-old'), true);
});
test('TQL-015: build plugin versions exact HTML/manifest; feature OFF emits no configured worker', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'travel-log-shell-')); t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, '.vite')); await writeFile(join(dir, '.vite/manifest.json'), JSON.stringify({ app: { file: 'assets/a.js', css: ['assets/a.css'] } }));
  await writeFile(join(dir, 'index.html'), '<html>one</html>');
  await travelLogShellPlugin(true).writeBundle({ dir }); const first = await readFile(join(dir, 'travel-log-sw.js'), 'utf8');
  assert.ok(first.includes('<html>one</html>')); assert.ok(!first.includes('const SHELL = null;'));
  await writeFile(join(dir, 'index.html'), '<html>two</html>'); await travelLogShellPlugin(true).writeBundle({ dir });
  assert.notEqual(first, await readFile(join(dir, 'travel-log-sw.js'), 'utf8'));
  await writeFile(join(dir, 'travel-log-sw.js'), 'off'); await travelLogShellPlugin(false).writeBundle({ dir });
  assert.equal(await readFile(join(dir, 'travel-log-sw.js'), 'utf8'), 'off');
});
