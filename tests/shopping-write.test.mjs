import test from 'node:test';
import assert from 'node:assert/strict';
import { updateShopping } from '../server/shopping-write.js';
const item = { id: '00000000-0000-4000-8000-000000000001', last_edited_time: '2026-12-04T04:00:00.000Z', properties: {
  상태: { id: 'status', type: 'status', status: { name: '예정' } }, 우선순위: { id: 'priority', type: 'select', select: { name: '보통' } },
} };
async function change(body = {}, options = {}) {
  const row = structuredClone(item); row.properties.상태.status.name = options.state ?? '예정';
  if (options.legacyRelation) row.properties['하위 항목'] = { type: 'relation', relation: [{ id: 'child' }] };
  const writes = [];
  const result = await updateShopping({ headers: { host: 'travel.example', origin: 'https://travel.example', 'content-type': 'application/json', ...options.headers },
    body: { field: 'status', value: '완료', version: row.last_edited_time, ...body } }, row, { token: 'fixture-only', behindVercel: true, legacy: options.legacyRelation,
    fetcher: async (url, init) => { writes.push({ url, init }); return new Response('', { status: options.upstream ?? 200 }); } });
  return { result, writes };
}
test('shopping completion and undo only PATCH the existing status property ID', async () => {
  const complete = await change(); assert.equal(complete.result[0], 200);
  assert.deepEqual(JSON.parse(complete.writes[0].init.body), { properties: { status: { status: { name: '완료' } } } });
  for (const value of ['예정', '진행중']) assert.equal((await change({ value }, { state: '완료' })).result[0], 200);
  assert.equal((await change({}, { state: '진행중' })).result[0], 200);
  assert.equal((await change({}, { state: '완료' })).writes.length, 0);
});

test('legacy shopping cannot bypass an ordinary checklist parent receipt guard', async () => {
  const result = await change({}, { legacyRelation: true });
  assert.equal(result.result[0], 409); assert.equal(result.writes.length, 0);
  assert.equal((await change({ field: 'priority', value: '높음' }, { legacyRelation: true })).result[0], 200);
});
test('priority accepts only existing options or null without updating any other property', async () => {
  for (const value of ['높음', '낮음', null]) {
    const result = await change({ field: 'priority', value });
    assert.equal(result.result[0], 200);
    assert.deepEqual(Object.keys(JSON.parse(result.writes[0].init.body).properties), ['priority']);
  }
});
test('user-authorized completion scope excludes direct intermediate, cancellation and cancelled reactivation', async () => {
  for (const [state, value] of [['예정', '진행중'], ['예정', '취소'], ['취소', '완료'], ['취소', '예정']]) {
    const result = await change({ value }, { state }); assert.equal(result.result[0], 400); assert.equal(result.writes.length, 0);
  }
});
test('shopping dates, category, relations, money, arbitrary fields and extra keys cannot be edited', async () => {
  for (const field of ['category', 'deadline', 'purchaseDate', '기한', '여행', '관련 지출', '__proto__', 'amount']) {
    const result = await change({ field, value: 'anything' }); assert.equal(result.result[0], 400); assert.equal(result.writes.length, 0);
  }
  assert.equal((await change({ extra: true })).result[0], 400);
  assert.equal((await change({ field: 'priority', value: '새 옵션' })).result[0], 400);
  assert.equal((await change({ field: 'priority', value: 'x'.repeat(1500) })).result[0], 400);
});
test('CSRF, stale version, wrong media and denied upstream are safe failures with no write retry', async () => {
  for (const [body, options, status] of [
    [{}, { headers: { origin: 'https://evil.example' } }, 403], [{}, { headers: { origin: undefined } }, 403],
    [{}, { headers: { 'content-type': 'text/plain' } }, 415], [{ version: 'old' }, {}, 409],
  ]) { const result = await change(body, options); assert.equal(result.result[0], status); assert.equal(result.writes.length, 0); }
  for (const upstream of [403, 429, 503]) { const result = await change({}, { upstream }); assert.equal(result.result[0], upstream === 403 ? 503 : 502); assert.equal(result.writes.length, 1); }
});
