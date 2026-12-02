import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsPath, redactAnalyticsEvent } from '../src/travelAnalytics.js';

test('analytics only uses fixed screen paths, excluding arbitrary identifiers', () => {
  assert.equal(analyticsPath('expenses'), '/travel/expenses');
  assert.equal(analyticsPath('checklist'), '/travel/checklist');
  for (const value of ['private-trip', '1121', '../../secrets', 'constructor', null]) assert.equal(analyticsPath(value), null);
});

test('analytics removes query, hash and extra event data and rejects unknown paths or custom events', () => {
  assert.deepEqual(redactAnalyticsEvent({ type: 'pageview', url: 'https://travel.example/travel/expenses?pin=1121#trip=private-id', extra: 'private' }),
    { type: 'pageview', url: 'https://travel.example/travel/expenses' });
  assert.deepEqual(redactAnalyticsEvent({ type: 'pageview', url: 'https://travel.example/?token=secret#trip=private' }),
    { type: 'pageview', url: 'https://travel.example/' });
  for (const url of ['https://travel.example/api/trips/private', 'https://travel.example/unknown', 'javascript:alert(1)', 'invalid']) {
    assert.equal(redactAnalyticsEvent({ type: 'pageview', url }), null);
  }
  assert.equal(redactAnalyticsEvent({ type: 'event', url: 'https://travel.example/', data: { pin: '1121' } }), null);
});
