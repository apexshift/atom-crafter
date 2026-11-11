// Bundles electron/morphClient.ts (and shared/canvasProtocol) into one ESM
// file so the preview iframe can load it as a virtual module without resolving
// relative imports (#767).
import { defineConfig } from 'vite';

export default defineConfig({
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
