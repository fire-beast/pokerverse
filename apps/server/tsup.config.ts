import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  clean: true,
  // Bundle workspace packages (they ship TypeScript source).
  noExternal: [/^@pokerverse\//],
});
