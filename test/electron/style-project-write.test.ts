// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { setVariable } from '../../electron-main/style/cssVars.ts';

const dirs: string[] = [];

function makeTmp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true });
  dirs.length = 0;
});

test('setVariable replaces the value and leaves the rest of the rule', () => {
  const project = makeTmp('style-write-');
  const rel = 'src/styles/base.css';
  const full = path.join(project, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const before = ':root { --ink: red; }\n';
  fs.writeFileSync(full, before);
  const start = before.indexOf('red');
  const result = setVariable(project, {
    file: rel,
    valueStart: start,
    valueEnd: start + 'red'.length,
    expect: 'red',
    value: 'blue',
  });
  expect(result).toEqual({ ok: true });
  expect(fs.readFileSync(full, 'utf8')).toBe(':root { --ink: blue; }\n');
});

test('setVariable leaves a stylesheet outside the project unchanged', () => {
  const project = makeTmp('style-write-');
  const name = `escape-${path.basename(project)}.css`;
  const outside = path.join(path.dirname(project), name);
  const before = ':root { --ink: red; }\n';
  fs.writeFileSync(outside, before);
  dirs.push(outside);
  const start = before.indexOf('red');
  expect(() =>
    setVariable(project, {
      file: `../${name}`,
      valueStart: start,
      valueEnd: start + 'red'.length,
      expect: 'red',
      value: 'blue',
    }),
  ).toThrow(/outside the project/i);
  expect(fs.readFileSync(outside, 'utf8')).toBe(before);
});
