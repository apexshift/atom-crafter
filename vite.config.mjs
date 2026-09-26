import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { parse } from 'react-docgen-typescript';
import { fileURLToPath } from 'node:url';
import { writeWidgetUsage } from './scripts/widget-usage.mjs';

// Compile-time only — SVGO output is never written back to the files in
// src/icons. Keep currentColor, view box, opacity, and evenodd fills.
const iconSvgo = {
  plugins: [
    {
      name: 'preset-default',
      params: {
        overrides: {
          removeViewBox: false,
          // Do not rewrite fills/strokes to currentColor; brand hex stays.
          convertColors: { currentColor: false },
          removeHiddenElems: false,
          convertShapeToPath: false,
          mergePaths: false,
          convertPathData: false,
        },
      },
    },
  ],
};

const rootDir = fileURLToPath(new URL('.', import.meta.url));

// Dev server only: say where the widget catalogue lives once Vite prints its URLs,
// and write the widget-usage.json importer index on startup.
const catalogueUrlPlugin = {
  name: 'catalogue-url',
  apply: 'serve',
  configureServer(server) {
    writeWidgetUsage(rootDir);

    const printUrls = server.printUrls;
    server.printUrls = () => {
      printUrls();
      const base = server.resolvedUrls?.local[0];
      if (base) console.log(`  ➜  Widget catalogue: ${new URL('catalogue.html', base).href}`);
    };
  },
};

// Dev server only: serves per-widget props as virtual modules.
// Resolved as virtual:props/src/ui/Button.tsx → JSON props object.
const cataloguePropsPlugin = {
  name: 'catalogue-props',
  apply: 'serve',
  resolveId(id) {
    if (id.startsWith('virtual:props/')) return '\0' + id;
  },
  load(id) {
    if (!id.startsWith('\0virtual:props/')) return;
    const file = id.slice('\0virtual:props/'.length);
    const absFile = file.startsWith('/') ? file : `${rootDir}${file}`;
    const docs = parse(absFile, {
      propFilter: (prop) => !prop.parent?.fileName.includes('node_modules'),
    });
    const props = docs[0]?.props ?? {};
    return `export default ${JSON.stringify(props)}`;
  },
};

export default defineConfig({
  plugins: [
    catalogueUrlPlugin,
    cataloguePropsPlugin,
    react(),
    // SVGR applies only to the icons catalog. User-project SVGs, public/
    // URLs, and CSS url(...) keep loading as URLs.
    svgr({
      include: /[/\\]src[/\\]icons[/\\].+\.svg(?:\?react)?$/,
      svgrOptions: {
        plugins: ['@svgr/plugin-svgo', '@svgr/plugin-jsx'],
        svgoConfig: iconSvgo,
        dimensions: true,
      },
    }),
  ],
  base: './',
  resolve: {
    // CodeMirror Facets/Fields use instanceof against @codemirror/state.
    // Two copies of that module (npm leftover vs pnpm, or nested peers)
    // make EditorState.create throw and the editor never mounts.
    dedupe: [
      '@codemirror/state',
      '@codemirror/view',
      '@codemirror/language',
      '@codemirror/commands',
      '@codemirror/autocomplete',
      '@codemirror/search',
      '@codemirror/lint',
    ],
  },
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
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
  },
});
