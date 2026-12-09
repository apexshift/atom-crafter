// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { findEngineViolations } from '../../scripts/engine-purity.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findEngineViolations', () => {
  it('fails a file under engine/ that imports node:fs', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/probe.ts', "import fs from 'node:fs';\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/probe.ts', line: 1, rule: 'import', detail: 'node:fs' },
    ]);
  });

  it('fails a type-only import of node:fs', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/probe.ts', "import type { PathLike } from 'node:fs';\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/probe.ts', line: 1, rule: 'import', detail: 'node:fs' },
    ]);
  });

  it('fails an export from node:fs', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/probe.ts', "export { readFileSync } from 'node:fs';\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/probe.ts', line: 1, rule: 'import', detail: 'node:fs' },
    ]);
  });

  it('fails import equals require of node:fs', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/probe.ts', "import fs = require('node:fs');\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/probe.ts', line: 1, rule: 'import', detail: 'node:fs' },
    ]);
  });

  it('fails dynamic import and require of node:fs', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/dynamic.ts', "export const load = () => import('node:fs');\n");
    makeFile('engine/required.ts', "export const fs = require('node:fs');\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/dynamic.ts', line: 1, rule: 'import', detail: 'node:fs' },
      { file: 'engine/required.ts', line: 1, rule: 'import', detail: 'node:fs' },
    ]);
  });

  it('fails imports of electron, react, and react-dom', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/electron.ts', "import { app } from 'electron';\n");
    makeFile('engine/react.ts', "import { createElement } from 'react';\n");
    makeFile('engine/jsx.ts', "import { jsx } from 'react/jsx-runtime';\n");
    makeFile('engine/dom.ts', "import { createPortal } from 'react-dom';\n");

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/dom.ts', line: 1, rule: 'import', detail: 'react-dom' },
      { file: 'engine/electron.ts', line: 1, rule: 'import', detail: 'electron' },
      { file: 'engine/jsx.ts', line: 1, rule: 'import', detail: 'react/jsx-runtime' },
      { file: 'engine/react.ts', line: 1, rule: 'import', detail: 'react' },
    ]);
  });

  it('fails await and for await', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/wait.ts', 'export const value = await Promise.resolve(1);\n');
    makeFile(
      'engine/loop.ts',
      'export async function run(items: AsyncIterable<number>) {\n  for await (const item of items) {\n    item;\n  }\n}\n',
    );

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/loop.ts', line: 2, rule: 'await', detail: 'await' },
      { file: 'engine/wait.ts', line: 1, rule: 'await', detail: 'await' },
    ]);
  });

  it('fails setTimeout, requestAnimationFrame, and requestIdleCallback', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('engine/timer.ts', 'setTimeout(() => {}, 0);\n');
    makeFile('engine/windowed.ts', 'window.setTimeout(() => {}, 0);\n');
    makeFile('engine/frame.ts', 'requestAnimationFrame(() => {});\n');
    makeFile('engine/idle.ts', 'requestIdleCallback(() => {});\n');

    expect(findEngineViolations(dir)).toEqual([
      { file: 'engine/frame.ts', line: 1, rule: 'timer', detail: 'requestAnimationFrame' },
      { file: 'engine/idle.ts', line: 1, rule: 'timer', detail: 'requestIdleCallback' },
      { file: 'engine/timer.ts', line: 1, rule: 'timer', detail: 'setTimeout' },
      { file: 'engine/windowed.ts', line: 1, rule: 'timer', detail: 'setTimeout' },
    ]);
  });

  it('ignores a comment, a string, and a relative import', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile(
      'engine/note.ts',
      "const text = \"import fs from 'node:fs'; await 1; setTimeout(() => {}, 0)\";\n" +
        "// import fs from 'node:fs'\n" +
        "import { clean } from './machine.ts';\n" +
        'export const started = clean;\n',
    );

    expect(findEngineViolations(dir)).toEqual([]);
  });

  it('ignores node:fs outside engine/', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile('electron-main/host.ts', "import fs from 'node:fs';\n");
    makeFile('engine/pure.ts', 'export const value = 1;\n');

    expect(findEngineViolations(dir)).toEqual([]);
  });

  it('passes on machine.ts and documentHost.ts', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-purity-'));
    makeFile(
      'engine/document/machine.ts',
      fs.readFileSync(path.join(root, 'engine/document/machine.ts'), 'utf8'),
    );
    makeFile(
      'engine/document/documentHost.ts',
      fs.readFileSync(path.join(root, 'engine/document/documentHost.ts'), 'utf8'),
    );

    expect(findEngineViolations(dir)).toEqual([]);
  });
});
