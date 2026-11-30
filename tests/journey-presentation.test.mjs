import test from 'node:test';
import assert from 'node:assert/strict';
import { journeyStage, journeyCollection, journeyCountdown } from '../src/journeyPresentation.js';
import { JOURNEY_GROUPS, groupDestination, validGroupHistory } from '../src/journeyNavigation.js';
import { readTripViewState, saveTripViewState } from '../src/tripViewState.js';

const trip = (id, status, date, calendarZone = 'Asia/Seoul') => ({ id, calendarZone, fields: { 상태: status, 여행기간: date } });
test('editorial collections preserve all trips, original status, and chronological policy', () => {
  const rows = [trip('old', '종료', '2025-01-01'), trip('late', '준비중', '2027-02-01'), trip('cancel', '취소', '2026-12-01'), trip('new', '완료', '2026-01-01'), trip('soon', '준비중', '2027-01-01'), trip('active', '여행중', '2026-12-01')];
  const snapshot = structuredClone(rows), result = journeyCollection(rows);
  assert.equal(result.featured.id, 'active');
  assert.deepEqual(result.planned.map(row => row.id), ['soon', 'late']);
  assert.deepEqual(result.completed.map(row => row.id), ['new', 'old']);
  assert.equal(result.cancelled[0].id, 'cancel');
  assert.equal(Object.values(result).filter(Array.isArray).flat().length, rows.length);
  assert.deepEqual(rows, snapshot);
  assert.equal(journeyStage(trip('x', '준비중', '2000-01-01')), 'planned');
  assert.equal(journeyStage(trip('x', '진행 중', '2026-01-01')), 'active');
});
test('countdown uses local calendar midnight and never guesses missing timezone or completed dates', () => {
  const now = Date.parse('2026-12-01T15:01:00Z');
  assert.equal(journeyCountdown(trip('x', '준비중', '2026-12-03'), now), 'D-1');
  assert.equal(journeyCountdown(trip('x', '준비중', '2026-12-02'), now), '출발일');
  assert.equal(journeyCountdown(trip('x', '준비중', null), now), null);
  assert.equal(journeyCountdown(trip('x', '준비중', '2026-12-03', null), now), null);
  assert.equal(journeyCountdown(trip('x', '완료', '2026-12-03'), now), null);
});
test('five groups retain every original route and validate per-trip remembered destinations', () => {
  assert.equal(new Set(JOURNEY_GROUPS.flatMap(group => group.tabs)).size, 12);
  const group = JOURNEY_GROUPS.find(group => group.id === 'prepare');
  assert.equal(groupDestination(group, 'overview', { prepare: 'shopping' }), 'shopping');
  assert.equal(groupDestination(group, 'checklist', { prepare: 'shopping' }), 'checklist');
  assert.equal(groupDestination(group, 'overview', { prepare: 'expenses' }), 'bookings');
  assert.deepEqual(validGroupHistory({ prepare: 'packing', spending: 'expenses', memories: 'invalid' }), { prepare: 'packing', spending: 'expenses' });
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const state = readTripViewState('a', storage);
  state.navGroups = { prepare: 'shopping' };
  state.filters.bookings.query = '예약';
  saveTripViewState('a', state, storage);
  assert.deepEqual(readTripViewState('a', storage).navGroups, state.navGroups);
  assert.equal(readTripViewState('a', storage).filters.bookings.query, '예약');
  assert.deepEqual(readTripViewState('b', storage).navGroups, {});
});
