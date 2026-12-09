// see docs/adr/0019
//
// Output: dist/electron/preload.js — the same path appPaths.preloadPath() returns.
// `electron` is kept external; every other import is inlined into the bundle.

import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: {
      entry: 'electron/preload.ts',
      formats: ['cjs'],
      fileName: () => 'preload.js',
    },
    outDir: 'dist/electron',
    // Never wipe the entire dist/electron dir — main.js lives there too.
    emptyOutDir: false,
    rollupOptions: {
      external: ['electron'],
    },
    // Keep readable for debugging; source maps for the rare stack trace.
    minify: false,
    sourcemap: true,
  },
});
