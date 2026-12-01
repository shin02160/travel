export function essentialsRows(rows, { status = null, order = 'original' } = {}) {
  const filtered = rows.filter(row => status === null || (status === '미완료'
    ? !['완료', '취소'].includes(row.fields.상태) : row.fields.상태 === status));
  return order === 'incomplete' ? filtered.toSorted((a, b) => Number(['완료', '취소'].includes(a.fields.상태)) - Number(['완료', '취소'].includes(b.fields.상태))) : filtered;
}

export function recordSearch(row, search, tab) {
  const values = ['shopping', 'checklist'].includes(tab)
    ? [row.title, ...['매장', '위치', '추천품목', '유형', '메모'].map(key => row.fields[key])] : [row.title];
  return values.some(value => typeof value === 'string' && value.toLowerCase().includes(search));
}

export function completedFootprints(groups) {
  return groups.flatMap(group => {
    const events = group.events.filter(event => event.row.fields.진행상태 === '완료');
    return events.length ? [{ ...group, events, activities: events.map(event => event.row) }] : [];
  });
}
