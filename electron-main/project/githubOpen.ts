// Open from GitHub on the welcome screen. `gh repo list` is the list, a
// pasted owner/repo or github.com URL is the same repository, and the clone
// lands in the folder the person picked. A missing or logged-out gh is said
// up front and points at `gh auth login`.

import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { run } from '../preview/run.ts';

const SLUG = /^[A-Za-z0-9._-]+$/;
const MISSING = 'GitHub CLI (gh) isn’t installed. Install it, then run gh auth login.';
const LOGGED_OUT = 'GitHub CLI isn’t signed in. Run gh auth login in a terminal.';

export type GhResult = { stdout: string; stderr: string };
export type GhRunner = (args: string[], cwd: string) => Promise<GhResult>;

export type GithubRepo = { nameWithOwner: string };
export type GithubRepoList =
  | { ok: true; repos: GithubRepo[] }
  | { ok: false; message: string };

export function parseGithubRepo(input: string): { owner: string; name: string } | null {
  const text = input.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!text) return null;
  const ssh = /^git@github\.com:([^/]+)\/([^/]+)$/i.exec(text);
  const web = /^https?:\/\/(?:www\.)?github\.com\/([^/]+)\/([^/]+)/i.exec(text);
  const short = /^([^/\s]+)\/([^/\s]+)$/.exec(text);
  const match = ssh ?? web ?? (text.includes(':') ? null : short);
  if (!match) return null;
  const owner = match[1] ?? '';
  const name = match[2] ?? '';
  if (!SLUG.test(owner) || !SLUG.test(name)) return null;
  return { owner, name };
}

const LIST_TIMEOUT_MS = 60_000;
const CLONE_TIMEOUT_MS = 10 * 60_000;

function ghCommand(args: string[], cwd: string, timeout: number): Promise<GhResult> {
  return run('gh', args, cwd, { timeout });
}

function failureText(err: unknown): string {
  if (typeof err !== 'object' || err === null) return '';
  const message = err instanceof Error ? err.message : '';
  const stderr = Reflect.get(err, 'stderr');
  const stdout = Reflect.get(err, 'stdout');
  return [message, typeof stderr === 'string' ? stderr : '', typeof stdout === 'string' ? stdout : ''].join('\n');
}

export async function listGithubRepos(
  runGh: GhRunner = (args, cwd) => ghCommand(args, cwd, LIST_TIMEOUT_MS),
  cwd = os.tmpdir(),
): Promise<GithubRepoList> {
  try {
    await runGh(['--version'], cwd);
  } catch {
    return { ok: false, message: MISSING };
  }
  try {
    const result = await runGh(['repo', 'list', '--limit', '1000', '--json', 'nameWithOwner'], cwd);
    const parsed: unknown = JSON.parse(result.stdout);
    if (!Array.isArray(parsed)) return { ok: false, message: LOGGED_OUT };
    const repos: GithubRepo[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const name = Reflect.get(item, 'nameWithOwner');
      if (typeof name !== 'string' || !parseGithubRepo(name)) continue;
      repos.push({ nameWithOwner: name });
    }
    return { ok: true, repos };
  } catch (err) {
    const text = failureText(err);
    const signedOut = /auth login|not logged|authentication|HTTP 4(?:01|03)/i.test(text);
    if (signedOut || !text.trim()) return { ok: false, message: LOGGED_OUT };
    const line = text.split('\n').map((part) => part.trim()).find(Boolean);
    return { ok: false, message: line ?? LOGGED_OUT };
  }
}

export async function cloneGithubRepo(
  parent: string,
  spec: string,
  runGh: GhRunner = (args, cwd) => ghCommand(args, cwd, CLONE_TIMEOUT_MS),
): Promise<string> {
  const repo = parseGithubRepo(spec);
  if (!repo) throw new Error('That is not a GitHub repository. Use owner/repo or a github.com URL.');
  if (!parent || !fs.existsSync(parent)) throw new Error('Choose where the project should go first.');
  const dir = path.join(parent, repo.name);
  if (fs.existsSync(dir)) throw new Error(`${repo.name} already exists in that folder.`);
  await runGh(['repo', 'clone', `${repo.owner}/${repo.name}`, dir], parent);
  return dir;
}
