import { readBody } from './auth-core.js';
import { propertyValue, belongsToTrip } from './notion-reader.js';
import { localChecklistDate } from '../src/checklistTiming.js';

const fields = { priority: ['우선순위', 'select'], status: ['상태', 'status'], packed: ['준비 완료', 'checkbox'] };

// Only existing, explicitly allowed properties may be written. No page creation,
// schema edits, arbitrary property names or client-supplied relation targets.
export async function updateChecklist(req, item, { reader, source, tripId, token, fetcher, signal, behindVercel, zone, now = Date.now() }) {
  const secure = behindVercel || Boolean(req.socket?.encrypted);
  if (!req.headers.host || req.headers.origin !== `${secure ? 'https' : 'http'}://${req.headers.host}`) {
    return [403, { error: 'origin_mismatch' }];
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') return [415, { error: 'expected_json' }];
  const body = await readBody(req);
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).sort().join(',') !== 'field,value,version' || !Object.hasOwn(fields, body.field)) return [400, { error: 'invalid_checklist_change' }];
  const [name, type] = fields[body.field];
  const prop = item.properties[name];
  if (prop?.type !== type || typeof prop.id !== 'string') return [409, { error: 'checklist_property_unavailable' }];
  if (!body.version || body.version !== item.last_edited_time) return [409, { error: 'checklist_conflict' }];
  if (body.field === 'priority' ? ![null, '높음', '보통', '낮음'].includes(body.value)
    : body.field === 'status' ? !['예정', '진행중', '완료'].includes(body.value) : typeof body.value !== 'boolean') {
    return [400, { error: 'invalid_checklist_change' }];
  }
  const packing = propertyValue(item.properties.분류) === '준비물';
  if ((body.field === 'packed' && !packing) || (body.field === 'status' && packing) || propertyValue(item.properties.분류) === '쇼핑') {
    return [400, { error: 'checklist_completion_source_mismatch' }];
  }
  // Repeated requests for the current state must not backfill historical dates.
  if (propertyValue(prop) === body.value) return [200, { saved: true, unchanged: true }];
  const properties = {};
  if (body.field !== 'priority') {
    // Until the final receipt procedure is writable, prevent premature parent
    // completion and reopening children underneath an already completed parent.
    const rows = await reader.query(source, tripId);
    const links = (page, key) => page.properties[key]?.relation ?? [];
    const related = rows.filter(page => links(page, '상위 항목').some(link => link.id === item.id));
    const parents = rows.filter(page => links(item, '상위 항목').some(link => link.id === page.id));
    if (['상위 항목', '하위 항목'].some(key => item.properties[key]?.has_more === true) ||
        links(item, '상위 항목').length > 1 || links(item, '상위 항목').some(link => link.id === item.id || !parents.some(page => page.id === link.id))) {
      return [409, { error: 'checklist_relation_review_required' }];
    }
    const seen = new Set([item.id]);
    let ancestors = parents;
    while (ancestors.length) {
      const parent = ancestors[0];
      if (seen.has(parent.id) || parent.properties['상위 항목']?.has_more === true || links(parent, '상위 항목').length > 1) {
        return [409, { error: 'checklist_relation_review_required' }];
      }
      seen.add(parent.id);
      const next = links(parent, '상위 항목');
      ancestors = rows.filter(page => next.some(link => link.id === page.id));
      if (ancestors.length !== next.length) return [409, { error: 'checklist_relation_review_required' }];
    }
    const completing = body.value === true || body.value === '완료';
    if (completing && (related.length || links(item, '하위 항목').length)) return [409, { error: 'checklist_parent_confirmation_required' }];
    const parentDone = page => propertyValue(page.properties.분류) === '준비물'
      ? propertyValue(page.properties['준비 완료']) === true : propertyValue(page.properties.상태) === '완료';
    if (!completing && parents.some(page => belongsToTrip(page, tripId) && parentDone(page))) {
      return [409, { error: 'checklist_parent_review_required' }];
    }
    const completedOn = item.properties.완료일;
    if (completedOn?.type !== 'date' || typeof completedOn.id !== 'string') return [409, { error: 'checklist_completion_date_unavailable' }];
    const localDate = completing ? localChecklistDate(now, zone) : null;
    if (completing && !localDate) return [409, { error: 'checklist_timezone_required' }];
    properties[completedOn.id] = { date: localDate ? { start: localDate } : null };
  }
  const value = type === 'checkbox' ? body.value : body.value === null ? null : { name: body.value };
  properties[prop.id] = { [type]: value };
  const result = await fetcher(`https://api.notion.com/v1/pages/${item.id}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-03-11', 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties }), redirect: 'error', signal,
  });
  // Never retry a write: the client must re-read after an ambiguous failure.
  if (!result.ok) return [result.status === 403 ? 503 : 502, { error: 'checklist_save_failed' }];
  return [200, { saved: true }];
}
