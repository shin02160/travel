import test from 'node:test';
import assert from 'node:assert/strict';
import { updatePacking } from '../server/packing-write.js';

const id = '00000000-0000-4000-8000-000000000001';
const foreign = '00000000-0000-4000-8000-000000000002';
const version = '2026-12-04T04:00:00.000Z';
const todo = { id, type: 'to_do', checked: false, text: '여권', version, children: [] };
async function change(body = {}, options = {}) {
  const writes = []; let reads = 0;
  const req = { headers: { host: 'travel.example', origin: 'https://travel.example', 'content-type': 'application/json', ...options.headers },
    body: { blockId: id, checked: true, version, ...body } };
  const result = await updatePacking(req, { reader: { readItemBody: async (pageId, config) => {
    assert.equal(pageId, 'approved-page'); assert.equal(config.editable, true); reads++;
    return { blocks: options.blocks ?? [{ id: 'heading', type: 'toggle', children: [todo] }] };
  } }, pageId: 'approved-page', token: 'fixture-only', behindVercel: true,
  fetcher: async (url, init) => { writes.push({ url, init }); return new Response('', { status: options.upstream ?? 200 }); } });
  return { result, writes, reads };
}
test('packing writes only checked on an existing nested to-do in the approved tree', async () => {
  const { result, writes } = await change();
  assert.equal(result[0], 200); assert.equal(writes.length, 1);
  assert.equal(writes[0].url, `https://api.notion.com/v1/blocks/${id}`);
  assert.equal(writes[0].init.method, 'PATCH');
  assert.deepEqual(JSON.parse(writes[0].init.body), { to_do: { checked: true } });
});
test('packing undo only clears its own boolean, repeated state is a no-op', async () => {
  const blocks = [{ ...todo, checked: true }];
  const undo = await change({ checked: false }, { blocks });
  assert.deepEqual(JSON.parse(undo.writes[0].init.body), { to_do: { checked: false } });
  const repeated = await change({}, { blocks });
  assert.equal(repeated.result[1].unchanged, true); assert.equal(repeated.writes.length, 0);
});
test('packing rejects CSRF, wrong media type and arbitrary fields before reading blocks', async () => {
  for (const [body, options, status] of [
    [{}, { headers: { origin: 'https://other.example' } }, 403],
    [{}, { headers: { origin: undefined } }, 403],
    [{}, { headers: { 'content-type': 'text/plain' } }, 415],
    [{ checked: 'true' }, {}, 400], [{ blockId: 'invalid' }, {}, 400], [{ blockId: [id] }, {}, 400],
    [{ version: '' }, {}, 400], [{ rich_text: [] }, {}, 400], [{ parentId: foreign }, {}, 400],
    [{ version: 'x'.repeat(1500) }, {}, 400],
  ]) {
    const result = await change(body, options); assert.equal(result.result[0], status); assert.equal(result.writes.length, 0); assert.equal(result.reads, 0);
  }
});
test('packing cannot target a foreign, omitted, deleted or non-to-do block', async () => {
  for (const [body, blocks] of [[{ blockId: foreign }, [todo]], [{}, []], [{}, [{ ...todo, type: 'paragraph' }]]]) {
    const result = await change(body, { blocks }); assert.equal(result.result[0], 404); assert.equal(result.writes.length, 0);
  }
});
test('packing rejects stale or missing block versions without overwriting content', async () => {
  assert.equal((await change({ version: 'old' })).result[0], 409);
  const result = await change({}, { blocks: [{ ...todo, version: null }] });
  assert.equal(result.result[0], 409); assert.equal(result.writes.length, 0);
});
test('upstream denial or failure is explicit and never triggers an automatic write retry', async () => {
  for (const [upstream, expected] of [[403, 503], [429, 502], [503, 502]]) {
    const result = await change({}, { upstream }); assert.equal(result.result[0], expected); assert.equal(result.writes.length, 1);
    assert.equal(result.result[1].error, 'packing_save_failed');
  }
});
