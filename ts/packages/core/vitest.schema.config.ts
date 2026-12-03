import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

export default mergeConfig(
  base,
  defineConfig({
    test: {
      include: [
        'test/utils/jsonSchema*.test.ts',
        'test/utils/schema*.test.ts',
        'test/utils/zodSchema*.test.ts',
        'test/models/customTool.test.ts',
        'test/tools/fileModifiers.test.ts',
      ],
    },
  })
);
