// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { previewClassRename, renameClass } from '../../electron-main/style/classRename.ts';

const FILES: Record<string, string> = {
  'src/styles/site.css': '.card { color: red; }\n.card-body { color: blue; }\n',
  'src/pages/index.astro': [
    '---',
    "import 'pkg/theme.css';",
    '---',
    '<div class="card">',
    '  <p class:list={["card", { on }]}>x</p>',
    '</div>',
  ].join('\n'),
  'src/scripts/mark.ts': 'export function mark(el: Element) { el.classList.add("card") }\n',
  'node_modules/pkg/theme.css': 'a { b: c; }\n.card { color: green; }\n',
};

let root: string;

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'class-rename-'));
  for (const [rel, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('previewClassRename', () => {
  test('lists the sites it will rewrite and the ones it cannot, with the reason', () => {
    const result = previewClassRename(root, { from: 'card', to: 'tile' });
    if (!result.ok) throw new Error(result.error);
    expect(result.preview.rewrites).toEqual([
      { file: 'src/pages/index.astro', line: 4, excerpt: '<div class="card">' },
      { file: 'src/styles/site.css', line: 1, excerpt: '.card { color: red; }' },
    ]);
    expect(result.preview.blocked).toEqual([
      { file: 'src/pages/index.astro', line: 5, excerpt: '<p class:list={["card", { on }]}>x</p>', reason: 'class-expression' },
      { file: 'src/scripts/mark.ts', line: 1, excerpt: 'export function mark(el: Element) { el.classList.add("card") }', reason: 'script-string' },
      { file: 'node_modules/pkg/theme.css', line: 2, excerpt: '.card { color: green; }', reason: 'external-stylesheet' },
    ]);
  });

  test('writes nothing', () => {
    previewClassRename(root, { from: 'card', to: 'tile' });
    for (const [rel, text] of Object.entries(FILES)) expect(read(rel)).toBe(text);
  });

  test('rejects a name the project already uses, and says so', () => {
    expect(previewClassRename(root, { from: 'card', to: 'card-body' })).toEqual({
      ok: false,
      error: ".card-body is already used in this project's stylesheets or markup.",
    });
  });

  test('rejects a name that is not a class name', () => {
    const result = previewClassRename(root, { from: 'card', to: '1tile' });
    expect(result.ok).toBe(false);
  });
});

describe('renameClass', () => {
  test('rewrites every rewritable site and leaves scripts and node_modules alone', () => {
    expect(renameClass(root, { from: 'card', to: 'tile' })).toEqual({ ok: true, files: 2, occurrences: 2 });
    expect(read('src/styles/site.css')).toBe('.tile { color: red; }\n.card-body { color: blue; }\n');
    expect(read('src/pages/index.astro')).toContain('<div class="tile">');
    expect(read('src/pages/index.astro')).toContain('class:list={["card", { on }]}');
    expect(read('src/scripts/mark.ts')).toBe(FILES['src/scripts/mark.ts']);
    expect(read('node_modules/pkg/theme.css')).toBe(FILES['node_modules/pkg/theme.css']);
  });

  test('leaves a skipped file to its editor', () => {
    renameClass(root, { from: 'card', to: 'tile', skip: [path.join(root, 'src/pages/index.astro')] });
    expect(read('src/pages/index.astro')).toBe(FILES['src/pages/index.astro']);
    expect(read('src/styles/site.css')).toContain('.tile {');
  });

  test('the inverse rename restores every file byte for byte', () => {
    renameClass(root, { from: 'card', to: 'tile' });
    renameClass(root, { from: 'tile', to: 'card' });
    for (const [rel, text] of Object.entries(FILES)) expect(read(rel)).toBe(text);
  });

  test('refuses a name that is not a class name', () => {
    expect(renameClass(root, { from: 'card', to: 'a b' }).ok).toBe(false);
    expect(read('src/styles/site.css')).toBe(FILES['src/styles/site.css']);
  });
});
