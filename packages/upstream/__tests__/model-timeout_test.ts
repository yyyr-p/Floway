import { expect, test } from 'vitest';

import { normalizeUpstreamTimeoutSeconds, UPSTREAM_TIMEOUT_MAX_SECONDS } from '../src/model.ts';

test('normalizeUpstreamTimeoutSeconds accepts null and bounded positive integers', () => {
  expect(normalizeUpstreamTimeoutSeconds(null)).toBeNull();
  expect(normalizeUpstreamTimeoutSeconds(1)).toBe(1);
  expect(normalizeUpstreamTimeoutSeconds(30)).toBe(30);
  expect(normalizeUpstreamTimeoutSeconds(UPSTREAM_TIMEOUT_MAX_SECONDS)).toBe(UPSTREAM_TIMEOUT_MAX_SECONDS);
});

test('normalizeUpstreamTimeoutSeconds rejects out-of-range and non-integer values', () => {
  expect(() => normalizeUpstreamTimeoutSeconds(undefined)).toThrow(/timeoutSeconds/);
  expect(() => normalizeUpstreamTimeoutSeconds(0)).toThrow(/timeoutSeconds/);
  expect(() => normalizeUpstreamTimeoutSeconds(-5)).toThrow(/timeoutSeconds/);
  expect(() => normalizeUpstreamTimeoutSeconds(1.5)).toThrow(/timeoutSeconds/);
  expect(() => normalizeUpstreamTimeoutSeconds(UPSTREAM_TIMEOUT_MAX_SECONDS + 1)).toThrow(/timeoutSeconds/);
  expect(() => normalizeUpstreamTimeoutSeconds('30')).toThrow(/timeoutSeconds/);
});
