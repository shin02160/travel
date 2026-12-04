import test from 'node:test';
import assert from 'node:assert/strict';
import { journeyTabHref, JOURNEY_GROUPS } from '../src/journeyNavigation.js';

test('full-menu links retain trip, date and other existing hash parameters for all tabs', () => {
  for (const tab of JOURNEY_GROUPS.flatMap(group => group.tabs)) {
    const result = journeyTabHref('#trip=fixture-trip&tab=overview&date=2026-12-05&view=retained', tab);
    const params = new URLSearchParams(result.slice(1));
    assert.equal(params.get('trip'), 'fixture-trip'); assert.equal(params.get('tab'), tab);
    assert.equal(params.get('date'), '2026-12-05'); assert.equal(params.get('view'), 'retained');
  }
});
test('full-menu destinations are limited to known local tabs', () => {
  assert.equal(journeyTabHref('#trip=fixture', 'javascript:bad'), null);
  assert.equal(journeyTabHref(null, 'shopping'), '#tab=shopping');
});
