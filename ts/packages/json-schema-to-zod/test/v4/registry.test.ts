import { describe, expect, it } from 'vitest';
import * as z4 from 'zod/v4';
import { version } from 'zod/v4/core';

import { ZOD_FLOOR, meetsZodFloor } from '../../src/zod-floor';

describe('v4 registry', () => {
  it('shares the global registry through globalThis', () => {
    expect((globalThis as { __zod_globalRegistry?: unknown }).__zod_globalRegistry).toBe(
      z4.globalRegistry
    );
  });

  it('runs on a copy that meets the floor', () => {
    expect(meetsZodFloor(version)).toBe(true);
    expect(meetsZodFloor(ZOD_FLOOR)).toBe(true);
    expect(meetsZodFloor({ major: 4, minor: 6, patch: 6 })).toBe(false);
    expect(meetsZodFloor({ major: 4, minor: 0, patch: 0 })).toBe(false);
    expect(meetsZodFloor({ major: 4, minor: 7, patch: 0 })).toBe(true);
    expect(meetsZodFloor({ major: 5, minor: 0, patch: 0 })).toBe(false);
  });
});
