// Registers a Module._extensions['.ts'] transpile hook (the one electron/main
// used before it ran from the dist emit), so Vitest capability tests can
// `require()` electron modules from source that use ESM `import` (including
// `import { ipcMain } from 'electron'`) and still intercept that load via
// Module.prototype.require.
'use strict';

const fs = require('fs');
const Module = require('module');
const ts = require('typescript');

let depth = 0;
let previous = null;
let previousResolve = null;

function install() {
  if (depth === 0) {
    previous = Module._extensions['.ts'];
    previousResolve = Module._resolveFilename;
    // Source files import `./x.js` (Node16/bundler specifiers). tsc emits
    // that file; this hook loads `./x.ts` instead. Without it, require() of
    // electron/preload.ts fails on `./canvas/canvasDomEngine.js`.
    Module._resolveFilename = function resolveTsFromJs(request, parent, isMain, options) {
      try {
        return previousResolve.call(this, request, parent, isMain, options);
      } catch (err) {
        if (
          err &&
          err.code === 'MODULE_NOT_FOUND' &&
          typeof request === 'string' &&
          request.startsWith('.') &&
          request.endsWith('.js')
        ) {
          try {
            return previousResolve.call(
              this,
              request.slice(0, -3) + '.ts',
              parent,
              isMain,
              options,
            );
          } catch {
            throw err;
          }
        }
        throw err;
      }
    };
    Module._extensions['.ts'] = function loadTypeScript(module, filename) {
      const source = fs.readFileSync(filename, 'utf8');
      const { outputText } = ts.transpileModule(source, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
          strict: true,
          skipLibCheck: true,
        },
        fileName: filename,
      });
      module._compile(outputText, filename);
    };
  }
  depth += 1;
}

function restore() {
  if (depth === 0) return;
  depth -= 1;
  if (depth > 0) return;
  if (previous) Module._extensions['.ts'] = previous;
  else delete Module._extensions['.ts'];
  previous = null;
  if (previousResolve) Module._resolveFilename = previousResolve;
  previousResolve = null;
}

module.exports = { install, restore };
