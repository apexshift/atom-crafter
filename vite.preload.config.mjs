// Bundles electron/preload.ts and all its local imports (including
// the electron/canvas/* engine modules) into a single CJS file so Electron 44's
// sandboxed preload can load it without calling require() on relative paths.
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
