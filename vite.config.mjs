import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    environmentOptions: {
      jsdom: { pretendToBeVisual: true, url: 'http://localhost:4321/#avb-design' },
    },
    // Exclude legacy node:test files until they are migrated in tickets #3–#5
    exclude: ['**/node_modules/**', '**/dist/**', 'test/roundtrip.test.js', 'test/selection.test.js'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
  },
});
