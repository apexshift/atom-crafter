// Where the app's files are, whichever way the main process is running.
//
// Electron runs the tsc emit under dist/ (dist/electron/*.js), while tests
// load the same modules straight from source (electron/*.ts). The files tsc
// does not emit — the content-config stubs — and everything outside the
// program (resources/, the renderer's dist/index.html, scripts/) stay where
// they are in the source tree, so they are found from the app root rather
// than from `__dirname`, which differs between the two. preload.ts is the
// Vite CJS bundle at dist/electron/preload.js (vite.preload.config.mjs);
// morphClient.ts is its own tsc program (tsconfig.morphClient.json) emitting
// into the same dist/electron/ directory as the main-process program.
// `preloadPath()` and `morphClientPath()` below resolve them next to main.js
// rather than treating them as source-tree-only.

import path from 'node:path';

// CommonJS has __filename: the dist emit, and the tests' transpile hook. A test
// that loads a module through Node's own type stripping evaluates it as ESM,
// where __filename does not exist — and that is always a run from source.
const moduleFile = typeof __filename === 'string' ? __filename : null;

/**
 * `.js` when running from the dist emit, `.ts` when running from source. tsc
 * rewrites static import specifiers itself but not a lazy `require()`, so a
 * lazy require names the target relative to the requiring file, with this
 * extension: `./x${MODULE_EXT}` or `../other/x${MODULE_EXT}`.
 */
export const MODULE_EXT = moduleFile ? path.extname(moduleFile) : '.ts';

/** `__dirname` for this module, guarded: only known under CommonJS (the dist emit or the transpile hook). */
function moduleDir(): string {
  if (!moduleFile) {
    throw new Error('This path is only known under CommonJS: the dist emit or the transpile hook.');
  }
  return path.dirname(moduleFile);
}

/** The directory holding package.json: the repo, or app.asar when packaged. */
export function appRoot(): string {
  const here = moduleDir();
  return MODULE_EXT === '.js' ? path.join(here, '..', '..') : path.join(here, '..');
}

/** electron/ in the source tree, where the non-emitted main-process files live. */
export const electronSourceDir = (): string => path.join(appRoot(), 'electron');

/**
 * The preload script's compiled output. Vite bundles it into dist/electron/
 * alongside main.js's own emit — real Electron runs always load main.ts from
 * there (MODULE_EXT === '.js'), so this is `__dirname`, same as main.js's own
 * directory. Under the tests' transpile hook (source mode) there is no sibling
 * emit to resolve to `__dirname`, so this falls back to the dist tree relative
 * to the app root instead, on the assumption a build has run.
 */
export function preloadPath(): string {
  return MODULE_EXT === '.js'
    ? path.join(moduleDir(), 'preload.js')
    : path.join(appRoot(), 'dist', 'electron', 'preload.js');
}

/**
 * The morph client's Vite-bundled ESM output — the page patcher handed to
 * every previewed page as a virtual module (see electron/preview/dev.ts and
 * vite.morph.config.mjs). Must be the bundle (canvasProtocol inlined), not a
 * tsc emit: the project's Vite cannot resolve relative imports into
 * AtomCrafter (#767). Resolves the same way preloadPath() does: next to the
 * dist emit in a real run, and under the app root when tests assume a build
 * has run.
 */
export function morphClientPath(): string {
  return MODULE_EXT === '.js'
    ? path.join(moduleDir(), 'morphClient.js')
    : path.join(appRoot(), 'dist', 'electron', 'morphClient.js');
}
