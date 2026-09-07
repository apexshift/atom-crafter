// @vitest-environment node
// Starting a site from a starter.
// Ported from test/starter.js

import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { createStarter, STARTERS } = require('../electron/starter.js') as {
  createStarter: (options: any) => Promise<any>;
  STARTERS: Record<string, { create: string }>;
};

const check = (what: string, condition: boolean, detail?: string) =>
  expect(condition, `${what}${detail ? ` — ${detail}` : ''}`).toBe(true);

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
  return file;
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
  let result: any;

  const calls = () => fs.readFileSync(path.join(root, 'calls.txt'), 'utf8').trim().split('\n');

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-starter-'));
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
  });

  afterAll(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  test('the starter this app ships with', () => {
    check('Lumos is a starter', !!STARTERS.lumos);
    check(
      'started with the framework\'s own scaffolder',
      STARTERS.lumos.create === 'lumos@latest',
      STARTERS.lumos.create
    );
  });

  test('a site', () => {
    check('the site lands in the folder it was named for', result.projectPath === dir, result.projectPath);
    check('with the starter in it', fs.existsSync(path.join(dir, 'src', 'pages', 'index.astro')));
    check('and its config', fs.existsSync(path.join(dir, 'astro.config.mjs')));

    check(
      'it runs npm create lumos@latest, in the chosen folder, under the chosen name',
      calls()[0] === 'create lumos@latest my-site --yes -- --no-install',
      calls()[0]
    );
    check('the log says what it ran', log.join('').includes('> npm create lumos@latest my-site'), log.join(''));
    check('and shows what it said', log.join('').includes('Ready.'), log.join(''));

    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    check('the package takes the site name', pkg.name === 'my-site', pkg.name);
    check('and keeps everything else', pkg.dependencies?.astro === '^7.1.4');

    check('it is a git repository', fs.existsSync(path.join(dir, '.git')));
    const commits = git(dir, ['rev-list', '--count', 'HEAD']).trim();
    check('starting at one commit', commits === '1', `${commits} commits`);
    check(
      'named after what it started from',
      /Start my-site from Lumos/.test(git(dir, ['log', '-1', '--pretty=%s'])),
      git(dir, ['log', '-1', '--pretty=%s']).trim()
    );
    let remotes = '';
    try {
      remotes = git(dir, ['remote']).trim();
    } catch {
      remotes = '';
    }
    check('and no remote pointing at the starter', remotes === '', remotes);
  });

  test('what it refuses', async () => {
    const refuses = async (options: any) => {
      try {
        await createStarter({ npm, parentPath: parent, ...options });
        return '';
      } catch (err: any) {
        return err.message;
      }
    };
    check('a folder that exists is refused', !!(await refuses({ name: 'my-site' })));
    check(
      'and says so plainly',
      /already exists/.test(await refuses({ name: 'my-site' })),
      await refuses({ name: 'my-site' })
    );
    check('an empty name is refused', /Give the site a name/.test(await refuses({ name: '  ' })));
    check(
      'a name that is not a folder name is refused',
      /letters, numbers/.test(await refuses({ name: 'my site/../etc' })),
      await refuses({ name: 'my site/../etc' })
    );
    check(
      'a starter nobody has heard of is refused',
      /not a starter/.test(await refuses({ starter: 'nope', name: 'x' }))
    );
    check(
      'and so is a folder that is not there',
      /Choose where/.test(await refuses({ parentPath: path.join(root, 'nowhere'), name: 'x' }))
    );
    check(
      'a refused name never reaches the command line',
      calls().length === 1,
      calls().join(' | ')
    );
  });

  test('a scaffolder that fails is a site that was not made, said out loud', async () => {
    const broken = fakeNpm(root, 'npm-fails', `console.error('E404 not found'); process.exit(1);`);
    let message = '';
    try {
      await createStarter({ npm: broken, parentPath: parent, name: 'doomed' });
    } catch (err: any) {
      message = err.message;
    }
    check('a scaffolder that fails fails the site', !!message, 'it returned as though it worked');
    check('with what it printed', /E404 not found/.test(message), message);
  });

  test('a scaffolder with no npm behind it says so in the terms the user can act on', async () => {
    let message = '';
    try {
      await createStarter({ npm: path.join(root, 'nowhere', 'npm'), parentPath: parent, name: 'nonpm' });
    } catch (err: any) {
      message = err.message;
    }
    check(
      'a missing npm is said in terms of what to install',
      /npm could not be found\. Install Node\.js/.test(message),
      message
    );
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
    check(
      "the scaffolder's own first commit is left alone",
      /Initial commit from the scaffolder/.test(git(own.projectPath, ['log', '-1', '--pretty=%s'])),
      git(own.projectPath, ['log', '-1', '--pretty=%s']).trim()
    );
    check(
      'and is still the only one',
      git(own.projectPath, ['rev-list', '--count', 'HEAD']).trim() === '1'
    );
  });

  test('a second site from the same starter is a second site, not a conflict', async () => {
    const second = await createStarter({ npm, parentPath: parent, name: 'another-site' });
    check('a second site is made alongside the first', fs.existsSync(second.projectPath));
    check(
      'with its own name',
      JSON.parse(fs.readFileSync(path.join(second.projectPath, 'package.json'), 'utf8')).name === 'another-site'
    );
  });
});
