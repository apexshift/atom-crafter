/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'src-not-to-electron',
      severity: 'error',
      comment:
        'src/ must not import the electron package or the electron/ tree, including type-only imports. Move the shared type into shared/.',
      from: { path: '^src/' },
      to: {
        path: ['^electron$', '^electron/', '(^|/)node_modules/electron/'],
      },
    },
    {
      name: 'electron-shared-not-to-src',
      severity: 'error',
      comment:
        'electron/ and shared/ must not import src/. Move the shared type into shared/.',
      from: { path: '^(electron|shared)/' },
      to: { path: '^src/' },
    },
    {
      name: 'ui-not-to-panels-ipc-app',
      severity: 'error',
      comment:
        'src/ui must not import src/panels, src/ipc, or src/App.tsx. Pass the value in as a prop or callback.',
      from: { path: '^src/ui/' },
      to: { path: ['^src/panels/', '^src/ipc/', '^src/App\\.tsx$'] },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'This cycle is a new dependency loop. Break it instead of adding it to the baseline.',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.deps.json' },
    enhancedResolveOptions: {
      extensions: ['.ts', '.tsx', '.d.ts', '.js', '.mjs', '.cjs', '.json'],
      mainFields: ['main', 'types', 'typings'],
    },
    baseline: {
      mode: 'shrink-only',
      staleEntriesSeverity: 'error',
    },
  },
};
