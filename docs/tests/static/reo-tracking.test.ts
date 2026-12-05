import { describe, expect, test } from 'bun:test';
import { REO_SCRIPT_URL, shouldLoadReoTracking } from '../../lib/reo-tracking';

describe('Reo.Dev pilot tracking', () => {
  test('loads on production and Vercel preview deployments', () => {
    expect(shouldLoadReoTracking('production')).toBe(true);
    expect(shouldLoadReoTracking('preview')).toBe(true);
  });

  test('stays off in local development and when VERCEL_ENV is unset', () => {
    expect(shouldLoadReoTracking('development')).toBe(false);
    expect(shouldLoadReoTracking(undefined)).toBe(false);
  });

  test('loads reo.js for the Composio client ID from Reo CDN', () => {
    expect(REO_SCRIPT_URL).toBe('https://static.reo.dev/e1b610a0d85ef86/reo.js');
  });
});
