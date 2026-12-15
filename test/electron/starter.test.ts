// @vitest-environment node
// Starting a site from a starter.
// Ported from test/starter.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
type StarterModule = {
  createStarter: (options: Record<string, unknown>) => Promise<{ ok: true; projectPath: string }>;
  STARTERS: Record<string, { create: string }>;
};
function requireStarter(): StarterModule {
  const _m = require('../../electron-main/project/starter.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as StarterModule;
}
const { createStarter, STARTERS } = requireStarter();
restoreTsLoader();
const git = (cwd: string, args: string[]) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });

const fakeNpm = (root: string, name: string, body: string) => {
  const file = path.join(root, name);
  fs.writeFileSync(
    file,
    `#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
fs.appendFileSync(${JSON.stringify(path.join(root, 'calls.txt'))}, process.argv.slice(2).join(' ') + '\\n');
const dir = path.join(process.cwd(), process.argv[4]);
${body}
`,
    { mode: 0o755 }
  );
  if (process.platform !== 'win32') return file;
  // Windows will not execute the shebang. A .cmd on PATH is what `shell`
  // finds, and `node` keeps the same argv the shebang gives the script.
  fs.writeFileSync(path.join(root, `${name}.cmd`), `@echo off\r\nnode "%~dp0${name}" %*\r\n`);
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === 'path') ?? 'Path';
  const current = process.env[key] ?? '';
  if (!current.split(path.delimiter).includes(root)) {
    process.env[key] = `${root}${path.delimiter}${current}`;
  }
  return name;
};

const SCAFFOLD = `
fs.mkdirSync(path.join(dir, 'src', 'pages'), { recursive: true });
fs.writeFileSync(
  path.join(dir, 'package.json'),
  JSON.stringify({ name: 'lumos-for-astro', version: '0.0.1', dependencies: { astro: '^7.1.4' } }, null, 2)
);
fs.writeFileSync(path.join(dir, 'src', 'pages', 'index.astro'), '<h1>Hi</h1>\\n');
fs.writeFileSync(path.join(dir, 'astro.config.mjs'), 'export default {}\\n');
console.log('Ready.');
`;

describe('starter — starting a site from a starter', { timeout: 30000 }, () => {
  let root: string;
  let npm: string;
  let parent: string;
  let dir: string;
  let log: string[];
  let result: { ok: true; projectPath: string };

  const calls = () => fs.readFileSync(path.join(root, 'calls.txt'), 'utf8').trim().split('\n');

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-starter-'));
    npm = fakeNpm(root, 'npm-ok', SCAFFOLD);
    parent = path.join(root, 'sites');
    fs.mkdirSync(parent);
    log = [];
    result = await createStarter({
      npm,
      parentPath: parent,
      name: 'my-site',
      onLog: (text: string) => log.push(text),
    });
    dir = path.join(parent, 'my-site');
  }, 30000);

  afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  test('the starter this app ships with', () => {
    expect(!!STARTERS.lumos, 'Lumos is a starter').toBe(true);
    expect(STARTERS.lumos.create === 'lumos@latest', ['started with the framework\'s own scaffolder', STARTERS.lumos.create].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a site', () => {
    expect(result.projectPath === dir, ['the site lands in the folder it was named for', result.projectPath].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fs.existsSync(path.join(dir, 'src', 'pages', 'index.astro')), 'with the starter in it').toBe(true);
    expect(fs.existsSync(path.join(dir, 'astro.config.mjs')), 'and its config').toBe(true);
    expect(fs.readFileSync(path.join(dir, 'astro.config.mjs'), 'utf8')).toBe('export default {}\n');
    expect(fs.existsSync(path.join(dir, 'tsconfig.json'))).toBe(false);

    expect(calls()[0] === 'create lumos@latest my-site --yes -- --no-install', ['it runs npm create lumos@latest, in the chosen folder, under the chosen name', calls()[0]].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(log.join('').includes('> npm create lumos@latest my-site'), ['the log says what it ran', log.join('')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(log.join('').includes('Ready.'), ['and shows what it said', log.join('')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    expect(pkg.name === 'my-site', ['the package takes the site name', pkg.name].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(pkg.dependencies?.astro === '^7.1.4', 'and keeps everything else').toBe(true);

    expect(fs.existsSync(path.join(dir, '.git')), 'it is a git repository').toBe(true);
    const meta = JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter/project.json'), 'utf8'));
    expect(meta).toEqual({ version: 1, starter: 'lumos', designSystem: false, cssLayers: 1 });
    const commits = git(dir, ['rev-list', '--count', 'HEAD']).trim();
    expect(commits === '1', ['starting at one commit', `${commits} commits`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/Start my-site from Lumos/.test(git(dir, ['log', '-1', '--pretty=%s'])), ['named after what it started from', git(dir, ['log', '-1', '--pretty=%s']).trim()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    let remotes = '';
    try {
      remotes = git(dir, ['remote']).trim();
    } catch {
      remotes = '';
    }
    expect(remotes === '', ['and no remote pointing at the starter', remotes].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what it refuses', async () => {
    const refuses = async (options: Record<string, unknown>) => {
      try {
        await createStarter({ npm, parentPath: parent, ...options });
        return '';
      } catch (err: unknown) {
        if (typeof err === 'object' && err !== null && 'message' in err) return String((err as { message: unknown }).message);
        return String(err);
      }
    };
    expect(!!(await refuses({ name: 'my-site' })), 'a folder that exists is refused').toBe(true);
    expect(/already exists/.test(await refuses({ name: 'my-site' })), ['and says so plainly', await refuses({ name: 'my-site' })].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/Give the site a name/.test(await refuses({ name: '  ' })), 'an empty name is refused').toBe(true);
    expect(/letters, numbers/.test(await refuses({ name: 'my site/../etc' })), ['a name that is not a folder name is refused', await refuses({ name: 'my site/../etc' })].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/not a starter/.test(await refuses({ starter: 'nope', name: 'x' })), 'a starter nobody has heard of is refused').toBe(true);
    expect(/Choose where/.test(await refuses({ parentPath: path.join(root, 'nowhere'), name: 'x' })), 'and so is a folder that is not there').toBe(true);
    expect(calls().length === 1, ['a refused name never reaches the command line', calls().join(' | ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a scaffolder that fails is a site that was not made, said out loud', async () => {
    const broken = fakeNpm(root, 'npm-fails', `console.error('E404 not found'); process.exit(1);`);
    let message = '';
    try {
      await createStarter({ npm: broken, parentPath: parent, name: 'doomed' });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'message' in err) message = String((err as { message: unknown }).message);
    }
    expect(!!message, ['a scaffolder that fails fails the site', 'it returned as though it worked'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(/E404 not found/.test(message), ['with what it printed', message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a scaffolder with no npm behind it says so in the terms the user can act on', async () => {
    let message = '';
    try {
      await createStarter({ npm: path.join(root, 'nowhere', 'npm'), parentPath: parent, name: 'nonpm' });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'message' in err) message = String((err as { message: unknown }).message);
    }
    expect(/npm could not be found\. Install Node\.js/.test(message), ['a missing npm is said in terms of what to install', message].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test("a scaffolder that starts a history of its own keeps it", async () => {
    const withGit = fakeNpm(
      root,
      'npm-git',
      `${SCAFFOLD}
const { execFileSync } = require('child_process');
const g = (...a) => execFileSync('git', a, { cwd: dir });
g('init', '-b', 'main');
g('add', '-A');
g('-c', 'user.email=t@t', '-c', 'user.name=T', 'commit', '-m', 'Initial commit from the scaffolder');
`
    );
    const own = await createStarter({ npm: withGit, parentPath: parent, name: 'has-history' });
    const subjects = git(own.projectPath, ['log', '--pretty=%s']);
    expect(/Initial commit from the scaffolder/.test(subjects), ["the scaffolder's own first commit is left alone", subjects.trim()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(git(own.projectPath, ['rev-list', '--count', 'HEAD']).trim() === '2', 'layering commits on top of that history').toBe(true);
  });

  test('a git failure leaves no .git directory behind', async () => {
    const brokenGit = fakeNpm(root, 'git-fails', `console.error('git: command not found'); process.exit(127);`);
    let logged = '';
    const result = await createStarter({
      npm,
      gitCmd: brokenGit,
      parentPath: parent,
      name: 'git-broken',
      onLog: (text: string) => { logged += text; },
    });
    expect(fs.existsSync(result.projectPath), 'the site directory exists').toBe(true);
    expect(!fs.existsSync(path.join(result.projectPath, '.git')), 'no partial .git left behind').toBe(true);
    expect(logged.includes('could not start a git history'), ['the log mentions the failure', logged].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('a second site from the same starter is a second site, not a conflict', async () => {
    const second = await createStarter({ npm, parentPath: parent, name: 'another-site' });
    expect(fs.existsSync(second.projectPath), 'a second site is made alongside the first').toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(second.projectPath, 'package.json'), 'utf8')).name === 'another-site', 'with its own name').toBe(true);
  });
});
