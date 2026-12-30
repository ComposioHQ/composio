import { describe, expect, test } from 'bun:test';
import { REO_SCRIPT_URL, shouldLoadReoTracking, writeTextWithoutReoTracking } from '../../lib/reo-tracking';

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

  test('copies Ask AI text through the native clipboard, skipping the writeText wrapper Reo installs', async () => {
    const nativeWrites: string[] = [];
    const reoWrites: string[] = [];
    class FakeClipboard {
      async writeText(text: string) {
        nativeWrites.push(text);
      }
    }
    const clipboard = new FakeClipboard();
    // reo.js replaces writeText on the navigator.clipboard instance.
    clipboard.writeText = async (text: string) => {
      reoWrites.push(text);
    };
    const original = { Clipboard: globalThis.Clipboard, navigator: globalThis.navigator };
    Object.assign(globalThis, { Clipboard: FakeClipboard, navigator: { clipboard } });
    try {
      await writeTextWithoutReoTracking('composio_api_key=secret');
    } finally {
      Object.assign(globalThis, original);
    }
    expect(nativeWrites).toEqual(['composio_api_key=secret']);
    expect(reoWrites).toEqual([]);
  });
});
