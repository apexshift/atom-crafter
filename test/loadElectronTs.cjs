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

function install() {
  if (depth === 0) {
    previous = Module._extensions['.ts'];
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
}

module.exports = { install, restore };
