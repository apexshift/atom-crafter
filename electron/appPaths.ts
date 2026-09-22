// Where the app's files are, whichever way the main process is running.
//
// Electron runs the tsc emit under dist/ (dist/electron/*.js), while tests
// load the same modules straight from source (electron/*.ts). The files tsc
// does not emit — preload.js, morphClient.js, the content-config stubs — and
// everything outside the program (resources/, the renderer's dist/index.html,
// scripts/) stay where they are in the source tree, so they are found from the
// app root rather than from `__dirname`, which differs between the two.

import path from 'node:path';

// CommonJS has __filename: the dist emit, and the tests' transpile hook. A test
// that loads a module through Node's own type stripping evaluates it as ESM,
// where __filename does not exist — and that is always a run from source.
const moduleFile = typeof __filename === 'string' ? __filename : null;

/**
 * `.js` when running from the dist emit, `.ts` when running from source. tsc
 * rewrites static import specifiers itself but not a lazy `require()`, so a
 * lazy require of a sibling names it as `./x${MODULE_EXT}`.
 */
export const MODULE_EXT = moduleFile ? path.extname(moduleFile) : '.ts';

/** The directory holding package.json: the repo, or app.asar when packaged. */
export function appRoot(): string {
  if (!moduleFile) {
    throw new Error('The app root is only known under CommonJS: the dist emit or the transpile hook.');
  }
  const here = path.dirname(moduleFile);
  return MODULE_EXT === '.js' ? path.join(here, '..', '..') : path.join(here, '..');
}

/** electron/ in the source tree, where the non-emitted main-process files live. */
export const electronSourceDir = (): string => path.join(appRoot(), 'electron');
