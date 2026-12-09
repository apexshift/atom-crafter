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
      name: 'features-not-to-other-features',
      severity: 'error',
      comment:
        'A file under src/features/<a>/ must not import src/features/<b>/ when <b> is a different feature. The panel host in src/panels/ composes features.',
      from: { path: '^src/features/([^/]+)/' },
      to: { path: '^src/features/[^/]+/', pathNot: '^src/features/$1/' },
    },
    {
      name: 'ui-not-to-features',
      severity: 'error',
      comment:
        'src/ui must not import src/features/. Pass the value in as a prop or callback.',
      from: { path: '^src/ui/' },
      to: { path: '^src/features/' },
    },
    {
      name: 'frame-not-to-electron-or-src',
      severity: 'error',
      comment:
        'frame/ is the canvas iframe. It must not import the electron package, the electron/ tree, or src/. Move the shared type into shared/.',
      from: { path: '^frame/' },
      to: {
        path: ['^electron$', '^electron/', '(^|/)node_modules/electron/', '^src/'],
      },
    },
    {
      name: 'frame-not-to-node',
      severity: 'error',
      comment:
        'frame/ is the canvas iframe and has no Node runtime. It must not import a Node core module, with or without the node: prefix.',
      from: { path: '^frame/' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'electron-not-to-frame',
      severity: 'error',
      comment:
        'Only electron/preload.ts may import frame/. Main and the rest of electron/ talk to the iframe through preload.',
      from: { path: '^electron/', pathNot: '^electron/preload\\.ts$' },
      to: { path: '^frame/' },
    },
    {
      name: 'app-settings-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron/app/main.ts may import electron/settings.ts. That module is the writer for settings.json.',
      from: { pathNot: '^electron/app/main\\.ts$' },
      to: { path: '^electron/settings\\.ts$' },
    },
    {
      name: 'recents-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron/app/main.ts may import electron/recents.ts. That module is the writer for recents.json.',
      from: { pathNot: '^electron/app/main\\.ts$' },
      to: { path: '^electron/recents\\.ts$' },
    },
    {
      name: 'app-host-files-only-owner',
      severity: 'error',
      comment:
        'Only app/main.ts, preview/thumbs.ts, preview/terminal.ts, settings.ts, and recents.ts may import electron/fs/hostFs.ts. That module writes the dev reopen file, the thumbnail cache, the terminal clipboard, settings.json, and recents.json. Project files go through projectFs.',
      from: {
        pathNot: [
          '^electron/app/main\\.ts$',
          '^electron/preview/thumbs\\.ts$',
          '^electron/preview/terminal\\.ts$',
          '^electron/settings\\.ts$',
          '^electron/recents\\.ts$',
          '^test/',
        ],
      },
      to: { path: '^electron/fs/hostFs\\.ts$' },
    },
    {
      name: 'project-meta-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron/design-system/designSystemProject.ts may import electron/project/projectMeta.ts. That module is the writer for .atomcrafter/project.json.',
      from: { pathNot: '^electron/design-system/designSystemProject\\.ts$' },
      to: { path: '^electron/project/projectMeta\\.ts$' },
    },
    {
      name: 'zustand-setters-only-owner',
      severity: 'error',
      comment:
        'A Zustand slice owner is its store module. Another store must not import it, because that import takes the slice setters. see docs/adr/0009',
      from: { path: '(^|/)use[A-Z][A-Za-z0-9]*Store\\.ts$' },
      to: { path: '(^|/)use[A-Z][A-Za-z0-9]*Store\\.ts$' },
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
