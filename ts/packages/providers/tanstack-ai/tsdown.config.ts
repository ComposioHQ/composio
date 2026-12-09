import { defineConfig } from 'tsdown';
import { baseConfig } from '../../../../tsdown.config.base.ts';

export default defineConfig({
  ...baseConfig,
  entry: ['src/index.ts', 'src/client.ts'],
  attw: { ...baseConfig.attw, entrypoints: ['.', './client'] },
  tsconfig: 'tsconfig.json',
});
