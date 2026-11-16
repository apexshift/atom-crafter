// Bundles electron/morphClient.ts (and shared/canvasProtocol) into one ESM
// file so the preview iframe can load it as a virtual module without resolving
// relative imports (#767).
import { defineConfig } from 'vite';

export default defineConfig({
  // A library build replaces import.meta.hot with undefined and deletes the
  // listener. The preview's dev server is what provides hot, and it only wires
  // a call that is still in this file, so the token has to survive the bundle.
  define: {
    'import.meta.hot': 'import.meta.hot',
  },
  build: {
    lib: {
      entry: 'electron/morphClient.ts',
      formats: ['es'],
      fileName: () => 'morphClient.js',
    },
    outDir: 'dist/electron',
    emptyOutDir: false,
    minify: false,
    sourcemap: true,
  },
});
