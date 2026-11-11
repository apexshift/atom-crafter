import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { fileURLToPath } from 'node:url';
import { writeWidgetUsage } from './scripts/widget-usage.mjs';
import { HASH } from './shared/canvasProtocol.ts';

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
const VIRTUAL_PROPS_PREFIX = '\0virtual:props/';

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
      if (base) {
        console.log(`  ➜  Widget catalogue:    ${new URL('catalogue.html', base).href}`);
        console.log(`  ➜  Registry browser:    ${new URL('registry-browser.html', base).href}`);
        console.log(`  ➜  Dependency graph:    ${new URL('dep-graph.html', base).href}`);
        console.log(`  ➜  Props gate proto:    ${new URL('props-gate.html', base).href}`);
      }
    };
  },
};

const cataloguePropsPlugin = {
  name: 'catalogue-props',
  apply: 'serve',
  resolveId(id) {
    if (id.startsWith('virtual:props/')) return VIRTUAL_PROPS_PREFIX + id.slice('virtual:props/'.length);
  },
  async load(id) {
    if (!id.startsWith(VIRTUAL_PROPS_PREFIX)) return;
    const file = id.slice(VIRTUAL_PROPS_PREFIX.length);
    const absFile = file.startsWith('/') ? file : `${rootDir}${file}`;
    const { parse } = await import('react-docgen-typescript');
    const parsed = parse(absFile, {
      propFilter: (prop) => prop.parent == null || !prop.parent.fileName.includes('node_modules'),
    });
    const props = parsed[0]?.props ?? {};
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
    rollupOptions: {
      output: {
        // Rolldown (Vite 8) takes the function form only.
        manualChunks(id) {
          if (id.includes('/node_modules/') && id.includes('/monaco-editor/')) return 'monaco-editor';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./test/setup.ts'],
    environmentOptions: {
      jsdom: { pretendToBeVisual: true, url: `http://localhost:4321/#${HASH.design}` },
    },
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
  },
});
