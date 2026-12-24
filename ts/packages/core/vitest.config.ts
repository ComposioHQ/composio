import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '#client_identity': path.resolve(__dirname, 'package.json'),
      '#platform': path.resolve(__dirname, 'src/platform/node.ts'),
      '#files': path.resolve(__dirname, 'src/models/Files.node.ts'),
      '#file_tool_modifier': path.resolve(
        __dirname,
        'src/utils/modifiers/FileToolModifier.node.ts'
      ),
      '#config_defaults': path.resolve(
        __dirname,
        'src/utils/config-defaults/ConfigDefaults.node.ts'
      ),
      '#ssrf_guard': path.resolve(__dirname, 'src/utils/ssrfGuard.node.ts'),
    },
  },
  test: {
    coverage: {
      provider: 'v8',
      include: [
        'src/utils/jsonSchema.ts',
        'src/utils/schemaPropertyKeys.ts',
        'src/utils/zodSchema.ts',
        'src/types/tool.types.ts',
        'src/utils/modifiers/FileToolModifier.utils.neutral.ts',
      ],
      exclude: [],
      reporter: ['text', 'json-summary', 'json'],
      thresholds: { perFile: true, lines: 100, branches: 100 },
    },
    exclude: ['**/node_modules/**', '**/dist/**', '**/test-e2e/**'],
  },
});
