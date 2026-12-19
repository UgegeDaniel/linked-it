import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  target: 'node22',
  outDir: 'dist',
  clean: true,
  splitting: false,
  // Bundle the workspace packages (they ship TypeScript source); keep npm deps external.
  noExternal: [/^@linkedit\//],
});
