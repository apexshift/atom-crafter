// @vitest-environment node
// Open from GitHub: gh repo list, a pasted owner/repo or URL, and a clone
// into the chosen parent folder. A missing or logged-out gh still explains
// itself and points at gh auth login.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  cloneGithubRepo,
  listGithubRepos,
  parseGithubRepo,
  type GhResult,
} from '../../electron-main/project/githubOpen.ts';

type Call = { args: string[]; cwd: string };

function runner(script: (call: Call) => GhResult | Promise<GhResult>) {
  const calls: Call[] = [];
  const run = async (args: string[], cwd: string): Promise<GhResult> => {
    const call = { args, cwd };
    calls.push(call);
    return script(call);
  };
  return { run, calls };
}

describe('Open from GitHub', () => {
  let root: string;

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  test('a pasted owner/repo or GitHub URL names the same repository', () => {
    expect(parseGithubRepo('apexshift/atom-crafter')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('https://www.github.com/apexshift/atom-crafter')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('https://github.com/apexshift/atom-crafter')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('https://github.com/apexshift/atom-crafter.git')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('git@github.com:apexshift/atom-crafter.git')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('https://github.com/apexshift/atom-crafter/tree/main')).toEqual({
      owner: 'apexshift',
      name: 'atom-crafter',
    });
    expect(parseGithubRepo('not a repo')).toBeNull();
    expect(parseGithubRepo('https://gitlab.com/apexshift/atom-crafter')).toBeNull();
  });

  test('gh repo list is the repository list, and a missing or logged-out gh points at gh auth login', async () => {
    const missing = runner(() => {
      const err = new Error('spawn gh ENOENT');
      Object.assign(err, { code: 'ENOENT' });
      throw err;
    });
    const missingResult = await listGithubRepos(missing.run);
    expect(missingResult.ok).toBe(false);
    if (!missingResult.ok) expect(missingResult.message).toContain('gh auth login');

    const loggedOut = runner((call) => {
      if (call.args[0] === '--version') return { stdout: 'gh version 2.0.0\n', stderr: '' };
      throw new Error('To get started with GitHub CLI, please run: gh auth login');
    });
    const loggedOutResult = await listGithubRepos(loggedOut.run);
    expect(loggedOutResult.ok).toBe(false);
    if (!loggedOutResult.ok) expect(loggedOutResult.message).toContain('gh auth login');
    expect(loggedOut.calls.some((call) => call.args[0] === 'repo' && call.args[1] === 'list')).toBe(true);

    const listed = runner((call) => {
      if (call.args[0] === '--version') return { stdout: 'gh version 2.0.0\n', stderr: '' };
      return { stdout: '[{"nameWithOwner":"apexshift/atom-crafter"}]\n', stderr: '' };
    });
    const listedResult = await listGithubRepos(listed.run);
    expect(listedResult).toEqual({ ok: true, repos: [{ nameWithOwner: 'apexshift/atom-crafter' }] });
  });

  test('cloning lands the repository in the chosen parent folder', async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-gh-open-'));
    const cloned = runner(() => ({ stdout: '', stderr: '' }));
    const projectPath = await cloneGithubRepo(root, 'https://github.com/apexshift/atom-crafter.git', cloned.run);
    expect(projectPath).toBe(path.join(root, 'atom-crafter'));
    expect(cloned.calls[0]?.args).toEqual([
      'repo',
      'clone',
      'apexshift/atom-crafter',
      path.join(root, 'atom-crafter'),
    ]);
  });
});
