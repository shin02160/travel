import { readBody } from './auth-core.js';
import { propertyValue } from './notion-reader.js';

// User-authorized shopping edits are completion/undo and priority only.
// Category, dates, relations, money and intermediate/cancel states stay in Notion.
export async function updateShopping(req, item, { token, fetcher, signal, behindVercel, legacy = false }) {
  const secure = behindVercel || Boolean(req.socket?.encrypted);
  if (!req.headers.host || req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host}`) return [403, { error: 'origin_mismatch' }];
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return [415, { error: 'expected_json' }];
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'field,value,version' ||
      !['status', 'priority'].includes(body.field)) return [400, { error: 'invalid_shopping_change' }];
  if (typeof body.version !== 'string' || !body.version || body.version !== item.last_edited_time) return [409, { error: 'shopping_conflict' }];
  const name = body.field === 'status' ? '상태' : '우선순위', type = body.field === 'status' ? 'status' : 'select';
  const prop = item.properties[name];
  if (prop?.type !== type || typeof prop.id !== 'string') return [409, { error: 'shopping_property_unavailable' }];
  if (body.field === 'priority' ? ![null, '높음', '보통', '낮음'].includes(body.value) : !['예정', '진행중', '완료'].includes(body.value)) return [400, { error: 'invalid_shopping_change' }];
  const current = propertyValue(prop);
  if (current === body.value) return [200, { saved: true, unchanged: true }];
  if (body.field === 'status' && legacy && ['상위 항목', '하위 항목'].some(name =>
    item.properties[name]?.has_more === true || item.properties[name]?.relation?.length)) return [409, { error: 'shopping_legacy_relation_review_required' }];
  if (body.field === 'status' && !(current === '완료' ? ['예정', '진행중'].includes(body.value) : ['예정', '진행중'].includes(current) && body.value === '완료')) {
    return [400, { error: 'shopping_transition_not_allowed' }];
  }
  const result = await fetcher(`https://api.notion.com/v1/pages/${item.id}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-03-11', 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { [prop.id]: { [type]: body.value === null ? null : { name: body.value } } } }), redirect: 'error', signal,
  });
  if (!result.ok) return [result.status === 403 ? 503 : 502, { error: 'shopping_save_failed' }];
  return [200, { saved: true }];
}
