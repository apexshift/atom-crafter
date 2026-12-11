// @vitest-environment node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { commentViolations } from '../../scripts/no-new-comments.mjs';

const script = fileURLToPath(new URL('../../scripts/no-new-comments.mjs', import.meta.url));
const fixLine =
  'Put the reason in an ADR and point at it with // see docs/adr/NNNN, or delete the comment.';
const effectsLine = '// effects (shadows/transforms/…) edit their raw CSS value for now.';

let dir = '';

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
  dir = '';
});

function linesOf(filePath: string, text: string) {
  const rows = text.split('\n');
  if (rows.at(-1) === '') rows.pop();
  return commentViolations(
    rows.map((row, index) => ({ path: filePath, line: index + 1, text: row })),
    () => text,
  );
}

function violation(filePath: string, line: number, text: string) {
  return { path: filePath, line, text };
}

describe('commentViolations', () => {
  it('fails a plain line comment', () => {
    expect(linesOf('src/a.ts', '// later\n')).toEqual([violation('src/a.ts', 1, '// later')]);
  });

  it('passes a code line', () => {
    expect(linesOf('src/a.ts', 'export const a = 1;\n')).toEqual([]);
  });

  it('passes a string that contains https://', () => {
    expect(linesOf('src/a.ts', 'const url = "https://example.com";\n')).toEqual([]);
  });

  it('passes eslint-disable-next-line with a reason', () => {
    const text = '// eslint-disable-next-line no-explicit-any -- the fixture is untyped\nexport const a = 1;\n';
    expect(linesOf('src/a.ts', text)).toEqual([]);
  });

  it('fails eslint-disable-next-line without a reason', () => {
    const line = '// eslint-disable-next-line no-explicit-any';
    expect(linesOf('src/a.ts', `${line}\nexport const a = 1;\n`)).toEqual([violation('src/a.ts', 1, line)]);
  });

  it('passes a described ts-expect-error under test/', () => {
    const text = '// @ts-expect-error the fixture is partial\nexport const value: number = "x";\n';
    expect(linesOf('test/a.ts', text)).toEqual([]);
    expect(linesOf('src/test/a.ts', text)).toEqual([]);
  });

  it('fails a described ts-expect-error outside test/', () => {
    const line = '// @ts-expect-error the fixture is partial';
    expect(linesOf('src/a.ts', `${line}\nexport const value: number = "x";\n`)).toEqual([
      violation('src/a.ts', 1, line),
    ]);
  });

  it('fails a bare ts-expect-error under test/', () => {
    const line = '// @ts-expect-error';
    expect(linesOf('test/a.ts', `${line}\nexport const a = 1;\n`)).toEqual([violation('test/a.ts', 1, line)]);
  });

  it('passes an ADR pointer and a pointer with a file name', () => {
    expect(linesOf('src/a.ts', 'export const a = 1;\n// see docs/adr/0018\n')).toEqual([]);
    expect(linesOf('src/a.ts', '// see docs/adr/0018-provenance.md\nexport const a = 1;\n')).toEqual([]);
  });

  it('fails an ADR pointer with a sentence after the number', () => {
    const line = '// see docs/adr/0018 because the old code was wrong';
    expect(linesOf('src/a.ts', `${line}\n`)).toEqual([violation('src/a.ts', 1, line)]);
  });

  it('passes a leading license header that contains Copyright', () => {
    expect(linesOf('src/a.ts', '// Copyright 2024 Atom Crafter\nexport const a = 1;\n')).toEqual([]);
  });

  it('passes a shebang followed by license lines', () => {
    const text = '#!/usr/bin/env node\n// Copyright 2024 Atom Crafter\n// SPDX-License-Identifier: MIT\nexport const a = 1;\n';
    expect(linesOf('scripts/a.mjs', text)).toEqual([]);
  });

  it('fails a jsx comment', () => {
    const line = '    {/* note */}';
    const text = `export const A = () => (\n  <div>\n${line}\n    <span />\n  </div>\n);\n`;
    expect(linesOf('src/a.tsx', text)).toEqual([violation('src/a.tsx', 3, line)]);
  });

  it('fails a later comment that contains Copyright', () => {
    const line = '// Copyright 2024 Atom Crafter';
    expect(linesOf('src/a.ts', `export const a = 1;\n${line}\n`)).toEqual([violation('src/a.ts', 2, line)]);
  });

  it('fails a trailing comment on a code line', () => {
    const line = 'export const a = 1; // note';
    expect(linesOf('src/a.ts', `${line}\n`)).toEqual([violation('src/a.ts', 1, line)]);
  });

  it('passes an added code line under a comment that was not added', () => {
    const text = '// old comment\nexport const a = 1;\n';
    expect(
      commentViolations([{ path: 'src/a.ts', line: 2, text: 'export const a = 1;' }], () => text),
    ).toEqual([]);
  });

  it('passes one copy of a comment line removed in the same diff', () => {
    const text = '/** kept */\nexport type A = { id: string };\n';
    const added = [{ path: 'shared/domain/pageNode.ts', line: 1, text: '/** kept */' }];
    const removed = [{ path: 'electron-renderer/page/node.ts', text: '/** kept */' }];
    expect(commentViolations(added, () => text, removed)).toEqual([]);
  });

  it('fails a second copy of a comment line removed once', () => {
    const text = '/** kept */\n/** kept */\nexport type A = { id: string };\n';
    const added = [
      { path: 'shared/domain/pageNode.ts', line: 1, text: '/** kept */' },
      { path: 'shared/domain/pageNode.ts', line: 2, text: '/** kept */' },
    ];
    const removed = [{ path: 'electron-renderer/page/node.ts', text: '/** kept */' }];
    expect(commentViolations(added, () => text, removed)).toEqual([
      violation('shared/domain/pageNode.ts', 2, '/** kept */'),
    ]);
  });

  it('fails the effects raw CSS comment', () => {
    expect(linesOf('electron-renderer/features/style-panel/EffectsSection.tsx', `${effectsLine}\n`)).toEqual([
      violation('electron-renderer/features/style-panel/EffectsSection.tsx', 1, effectsLine),
    ]);
  });

  it('passes a keydown binding marker with a reason and fails one without', () => {
    expect(linesOf('electron-renderer/a.ts', '// widget-local: Escape closes the menu.\n')).toEqual([]);
    expect(linesOf('electron-renderer/a.ts', '// global-shortcut: panel tab toggles.\n')).toEqual([]);
    expect(linesOf('electron-renderer/a.ts', '// widget-local:\n')).toEqual([
      violation('electron-renderer/a.ts', 1, '// widget-local:'),
    ]);
  });

  it('passes a vitest environment pragma and fails a plain block comment', () => {
    expect(linesOf('test/scripts/no-new-comments.test.ts', '// @vitest-environment node\n')).toEqual([]);
    expect(linesOf('test/a.ts', '// @vitest-environment jsdom\n')).toEqual([]);
    const block = '/* a block comment */';
    expect(linesOf('src/a.ts', `${block}\nexport const a = 1;\n`)).toEqual([violation('src/a.ts', 1, block)]);
  });

  it('ignores markdown, yaml, css, and astro', () => {
    for (const filePath of ['notes.md', 'notes.yaml', 'notes.yml', 'theme.css', 'page.astro']) {
      expect(linesOf(filePath, '// later\n')).toEqual([]);
    }
  });

  it('does not treat a shebang as a comment', () => {
    expect(linesOf('scripts/tool.mjs', '#!/usr/bin/env node\nexport const a = 1;\n')).toEqual([]);
  });
});

describe('no-new-comments cli', () => {
  it('fails a commit that adds a plain comment and passes an ADR pointer', { timeout: 20000 }, () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-new-comments-'));
    const bad = runCommit(path.join(dir, 'bad'), 'export const a = 1;\n// later\n');
    expect(bad.status, `${bad.stdout}\n${bad.stderr}`).toBe(1);
    expect(bad.stdout).toContain('a.ts:2: // later');
    expect(bad.stdout).toContain(fixLine);

    const good = runCommit(path.join(dir, 'good'), 'export const a = 1;\n// see docs/adr/0001\n');
    expect(good.status, `${good.stdout}\n${good.stderr}`).toBe(0);
    expect(good.stdout.trim()).toBe('0 new comments');
  });

  it('passes a doc comment moved into a new file and fails a comment added beside it', { timeout: 20000 }, () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'no-new-comments-'));
    const cwd = path.join(dir, 'move');
    fs.mkdirSync(cwd);
    git(cwd, ['init']);
    const moved = '/** Source positions and layout every node may carry for round-tripping. */\nexport type Trivia = { id: string };\n';
    fs.writeFileSync(path.join(cwd, 'a.ts'), moved);
    git(cwd, ['add', 'a.ts']);
    git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'base']);
    const parent = git(cwd, ['rev-parse', 'HEAD']).trim();
    fs.writeFileSync(path.join(cwd, 'a.ts'), 'export type Trivia = { id: string };\n');
    fs.writeFileSync(path.join(cwd, 'b.ts'), moved);
    git(cwd, ['add', 'a.ts', 'b.ts']);
    git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'move']);
    const afterMove = spawnSync(process.execPath, [script, '--base', parent], { cwd, encoding: 'utf8' });
    expect(afterMove.status, `${afterMove.stdout}\n${afterMove.stderr}`).toBe(0);
    expect(afterMove.stdout.trim()).toBe('0 new comments');

    fs.writeFileSync(path.join(cwd, 'b.ts'), `${moved}// later\n`);
    git(cwd, ['add', 'b.ts']);
    git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'add']);
    const afterAdd = spawnSync(process.execPath, [script, '--base', parent], { cwd, encoding: 'utf8' });
    expect(afterAdd.status, `${afterAdd.stdout}\n${afterAdd.stderr}`).toBe(1);
    expect(afterAdd.stdout).toContain('b.ts:3: // later');
  });
});

function gitEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GIT_AUTHOR_NAME: 'Comment Gate',
    GIT_AUTHOR_EMAIL: 'gate@example.com',
    GIT_COMMITTER_NAME: 'Comment Gate',
    GIT_COMMITTER_EMAIL: 'gate@example.com',
  };
}

function git(cwd: string, args: string[]) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: gitEnv() });
  expect(result.status, result.stderr ?? '').toBe(0);
  return result.stdout;
}

function runCommit(cwd: string, next: string) {
  fs.mkdirSync(cwd);
  git(cwd, ['init']);
  fs.writeFileSync(path.join(cwd, 'a.ts'), 'export const a = 1;\n');
  git(cwd, ['add', 'a.ts']);
  git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'base']);
  const parent = git(cwd, ['rev-parse', 'HEAD']).trim();
  fs.writeFileSync(path.join(cwd, 'a.ts'), next);
  git(cwd, ['add', 'a.ts']);
  git(cwd, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'change']);
  return spawnSync(process.execPath, [script, '--base', parent], { cwd, encoding: 'utf8' });
}
