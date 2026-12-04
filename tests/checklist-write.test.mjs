import test from 'node:test';
import assert from 'node:assert/strict';
import { updateChecklist } from '../server/checklist-write.js';
const id = '00000000-0000-4000-8000-000000000001';
const prop = (type, value, id = type) => ({ type, id, [type]: value });
const makeItem = () => ({ id, last_edited_time: '2026-12-04T01:00:00.000Z', properties: {
  상태: prop('status', { name: '진행중' }), 우선순위: prop('select', { name: '보통' }, 'priority'),
  분류: prop('select', { name: '서류' }), '준비 완료': prop('checkbox', false),
  완료일: prop('date', null, 'completedOn'),
} });
async function change(body = {}, options = {}) {
  const item = options.item ?? makeItem(); const calls = [];
  const req = { headers: { host: 'travel.example', origin: 'https://travel.example', 'content-type': 'application/json', ...options.headers },
    body: { field: 'status', value: '완료', version: item.last_edited_time, ...body } };
  const result = await updateChecklist(req, item, { reader: { query: async () => options.rows ?? [] }, source: 'source', tripId: 'trip', token: 'test-only',
    behindVercel: true, zone: options.zone === undefined ? 'Asia/Seoul' : options.zone, now: Date.parse('2026-12-03T16:00:00Z'),
    fetcher: async (url, init) => { calls.push({ url, init }); return new Response('', { status: options.upstream ?? 200 }); } });
  return { result, calls };
}
test('writes only the existing property ID and never retries upstream mutations', async () => {
  const { result, calls } = await change();
  assert.equal(result[0], 200); assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].init.body), { properties: { completedOn: { date: { start: '2026-12-04' } }, status: { status: { name: '완료' } } } });
  assert.equal(calls[0].init.method, 'PATCH');
  const failed = await change({}, { upstream: 503 }); assert.equal(failed.result[0], 502); assert.equal(failed.calls.length, 1);
});

test('completion date uses destination calendar date; undo clears it; priority never backfills', async () => {
  const itemDone = makeItem(); itemDone.properties.상태.status.name = '완료';
  const undo = await change({ value: '진행중' }, { item: itemDone });
  assert.deepEqual(JSON.parse(undo.calls[0].init.body).properties.completedOn, { date: null });
  const priority = await change({ field: 'priority', value: '높음' });
  assert.deepEqual(Object.keys(JSON.parse(priority.calls[0].init.body).properties), ['priority']);
  const unknown = await change({}, { zone: null }); assert.equal(unknown.result[1].error, 'checklist_timezone_required'); assert.equal(unknown.calls.length, 0);
  const item = makeItem(); delete item.properties.완료일;
  assert.equal((await change({}, { item })).result[1].error, 'checklist_completion_date_unavailable');
});

test('repeating the current completed state never invents a historical completion date', async () => {
  const item = makeItem(); item.properties.상태.status.name = '완료';
  const result = await change({}, { item });
  assert.equal(result.result[0], 200); assert.equal(result.result[1].unchanged, true); assert.equal(result.calls.length, 0);
});
test('priority mapping allows clearing; completion source cannot be crossed', async () => {
  assert.equal((await change({ field: 'priority', value: null })).result[0], 200);
  assert.equal((await change({ field: 'priority', value: '낮음' })).result[0], 200);
  assert.equal((await change({ field: 'packed', value: true })).result[0], 400);
  const item = makeItem(); item.properties.분류.select.name = '준비물';
  assert.equal((await change({ field: 'packed', value: true }, { item })).result[0], 200);
  assert.equal((await change({}, { item })).result[0], 400);
});
test('rejects CSRF, stale version, arbitrary properties and unexpected data without writes', async () => {
  for (const [body, options, status] of [
    [{}, { headers: { origin: 'https://evil.example' } }, 403],
    [{}, { headers: { 'content-type': 'text/plain' } }, 415],
    [{ version: 'old' }, {}, 409], [{ field: '__proto__' }, {}, 400],
    [{ field: '여행', value: id }, {}, 400], [{ value: '삭제' }, {}, 400],
    [{ extra: true }, {}, 400], [{ field: 'priority', value: 'x'.repeat(1100) }, {}, 400],
  ]) { const result = await change(body, options); assert.equal(result.result[0], status); assert.equal(result.calls.length, 0); }
});
test('blocks parent completion until final receipt confirmation is supported', async () => {
  const item = makeItem(); item.properties['하위 항목'] = prop('relation', [{ id: 'child' }]);
  const result = await change({}, { item }); assert.equal(result.result[0], 409); assert.equal(result.calls.length, 0);
  assert.equal((await change({ field: 'priority', value: '높음' }, { item })).result[0], 200);
});
test('blocks reopening under completed parent and unresolved relations', async () => {
  const item = makeItem(); item.properties['상위 항목'] = prop('relation', [{ id: 'parent' }]);
  const parent = { id: 'parent', properties: { 상태: prop('status', { name: '완료' }), 여행: { type: 'relation', has_more: false, relation: [{ id: 'trip' }] } } };
  assert.equal((await change({ value: '예정' }, { item, rows: [parent] })).result[1].error, 'checklist_parent_review_required');
  assert.equal((await change({ value: '예정' }, { item })).result[1].error, 'checklist_relation_review_required');
});
