/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'src-not-to-electron',
      severity: 'error',
      comment:
        'electron-renderer/ must not import the electron package or the electron-main/ tree, including type-only imports. Move the shared type into shared/.',
      from: { path: '^electron-renderer/' },
      to: {
        path: ['^electron$', '^electron-main/', '(^|/)node_modules/electron/'],
      },
    },
    {
      name: 'electron-shared-not-to-src',
      severity: 'error',
      comment:
        'electron-main/ and shared/ must not import electron-renderer/. Move the shared type into shared/.',
      from: { path: '^(electron-main|shared)/' },
      to: { path: '^electron-renderer/' },
    },
    {
      name: 'ui-not-to-platform-or-app',
      severity: 'error',
      comment:
        'electron-renderer/primitives/ui must not import electron-renderer/platform or electron-renderer/app/App.tsx. Pass the value in as a prop or callback.',
      from: { path: '^electron-renderer/primitives/ui/' },
      to: { path: ['^electron-renderer/platform/', '^electron-renderer/app/App\\.tsx$'] },
    },
    {
      name: 'platform-not-to-features',
      severity: 'error',
      comment:
        'electron-renderer/platform must not import electron-renderer/features. The IPC client has no feature knowledge. electron-renderer/app is the composer that imports features.',
      from: { path: '^electron-renderer/platform/' },
      to: { path: '^electron-renderer/features/' },
    },
    {
      name: 'primitives-not-to-features-app-main',
      severity: 'error',
      comment:
        'electron-renderer/primitives must not import electron-renderer/features, electron-renderer/app, or electron-main. Visual pieces have no product knowledge.',
      from: { path: '^electron-renderer/primitives/' },
      to: { path: ['^electron-renderer/features/', '^electron-renderer/app/', '^electron-main/'] },
    },
    {
      name: 'features-not-to-other-features',
      severity: 'error',
      comment:
        'A file under electron-renderer/features/<a>/ must not import electron-renderer/features/<b>/ when <b> is a different feature. The panel host in electron-renderer/app composes features.',
      from: { path: '^electron-renderer/features/([^/]+)/' },
      to: { path: '^electron-renderer/features/[^/]+/', pathNot: '^electron-renderer/features/$1/' },
    },
    {
      name: 'ui-not-to-features',
      severity: 'error',
      comment:
        'electron-renderer/primitives/ui must not import electron-renderer/features/. Pass the value in as a prop or callback.',
      from: { path: '^electron-renderer/primitives/ui/' },
      to: { path: '^electron-renderer/features/' },
    },
    {
      name: 'frame-not-to-electron-or-src',
      severity: 'error',
      comment:
        'frame/ is the canvas iframe. It must not import the electron package, the electron-main/ tree, or electron-renderer/. Move the shared type into shared/.',
      from: { path: '^frame/' },
      to: {
        path: ['^electron$', '^electron-main/', '(^|/)node_modules/electron/', '^electron-renderer/'],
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
        'Only electron-main/preload.ts may import frame/. Main and the rest of electron-main/ talk to the iframe through preload.',
      from: { path: '^electron-main/', pathNot: '^electron-main/preload\\.ts$' },
      to: { path: '^frame/' },
    },
    {
      name: 'app-settings-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron-main/app/main.ts may import electron-main/app/settings.ts. That module is the writer for settings.json.',
      from: { pathNot: '^electron-main/app/main\\.ts$' },
      to: { path: '^electron-main/app/settings\\.ts$' },
    },
    {
      name: 'recents-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron-main/app/main.ts may import electron-main/app/recents.ts. That module is the writer for recents.json.',
      from: { pathNot: '^electron-main/app/main\\.ts$' },
      to: { path: '^electron-main/app/recents\\.ts$' },
    },
    {
      name: 'app-host-files-only-owner',
      severity: 'error',
      comment:
        'Only app/main.ts, preview/thumbs.ts, preview/terminal.ts, settings.ts, and recents.ts may import electron-main/documents/hostFs.ts. That module writes the dev reopen file, the thumbnail cache, the terminal clipboard, settings.json, and recents.json. Project files go through projectFs.',
      from: {
        pathNot: [
          '^electron-main/app/main\\.ts$',
          '^electron-main/preview/thumbs\\.ts$',
          '^electron-main/preview/terminal\\.ts$',
          '^electron-main/app/settings\\.ts$',
          '^electron-main/app/recents\\.ts$',
          '^test/',
        ],
      },
      to: { path: '^electron-main/documents/hostFs\\.ts$' },
    },
    {
      name: 'project-meta-setters-only-owner',
      severity: 'error',
      comment:
        'Only electron-main/project/scaffold.ts, electron-main/project/layerUpgrade.ts and electron-main/design-system/designSystemProject.ts may import electron-main/documents/projectMeta.ts. That module is the writer for .atomcrafter/project.json.',
      from: { pathNot: '^electron-main/(project/scaffold|project/layerUpgrade|design-system/designSystemProject)\\.ts$' },
      to: { path: '^electron-main/documents/projectMeta\\.ts$' },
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
