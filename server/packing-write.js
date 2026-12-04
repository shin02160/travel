import { readBody } from './auth-core.js';

const ID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
function findTodo(blocks, id) {
  for (const block of blocks) {
    if (block.id === id && block.type === 'to_do') return block;
    const nested = findTodo(block.children ?? [], id);
    if (nested) return nested;
  }
  return null;
}

// Caller has verified the trip PIN and the named direct child page. Re-read its
// current tree rather than trusting a client-supplied page or block parent.
export async function updatePacking(req, { reader, pageId, token, fetcher, signal, behindVercel }) {
  const secure = behindVercel || Boolean(req.socket?.encrypted);
  if (!req.headers.host || req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host}`) return [403, { error: 'origin_mismatch' }];
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return [415, { error: 'expected_json' }];
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join(',') !== 'blockId,checked,version' ||
      typeof body.blockId !== 'string' || !ID.test(body.blockId) || typeof body.checked !== 'boolean' || typeof body.version !== 'string' || !body.version) {
    return [400, { error: 'invalid_packing_change' }];
  }
  const tree = await reader.readItemBody(pageId, { editable: true });
  const block = findTodo(tree.blocks, body.blockId.toLowerCase());
  if (!block) return [404, { error: 'packing_item_not_found' }];
  if (!block.version || block.version !== body.version) return [409, { error: 'packing_conflict' }];
  if (block.checked === body.checked) return [200, { saved: true, unchanged: true }];
  const response = await fetcher(`https://api.notion.com/v1/blocks/${block.id}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-03-11', 'Content-Type': 'application/json' },
    body: JSON.stringify({ to_do: { checked: body.checked } }), redirect: 'error', signal,
  });
  // An ambiguous response can mean the write succeeded. Never retry a mutation.
  if (!response.ok) return [response.status === 403 ? 503 : 502, { error: 'packing_save_failed' }];
  return [200, { saved: true }];
}
