// @vitest-environment node
// gitPublishWorkflow — publish-to-GitHub orchestration (#271).
//
// Seams: slugifyRepoName (pure) and runGitPublishWorkflow (validate →
// auto-commit when needed → createGitHubRepository → repo URL).

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const commit = vi.fn();
const publish = vi.fn();

vi.mock('../../electron-renderer/platform/ipc', () => ({
  ipc: {
    git: {
      commit: (...args: unknown[]) => commit(...args),
      publish: (...args: unknown[]) => publish(...args),
    },
  },
}));

import {
  createGitHubRepository,
  runGitPublishWorkflow,
  slugifyRepoName,
} from '../../electron-renderer/features/git/gitPublishWorkflow.ts';

beforeEach(() => {
  commit.mockReset();
  publish.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('slugifyRepoName', () => {
  test('lowercases and replaces non-alphanumeric runs with hyphens', () => {
    expect(slugifyRepoName('My Cool Site')).toBe('my-cool-site');
    expect(slugifyRepoName('Hello_World')).toBe('hello-world');
  });

  test('strips leading and trailing hyphens', () => {
    expect(slugifyRepoName('---Hello---')).toBe('hello');
    expect(slugifyRepoName('  Spaces  ')).toBe('spaces');
  });

  test('preserves internal hyphens already present', () => {
    expect(slugifyRepoName('already-slug')).toBe('already-slug');
  });
});

describe('createGitHubRepository', () => {
  test('calls ipc.git.publish and returns the repo URL on success', async () => {
    publish.mockResolvedValue({
      ok: true,
      value: { ok: true, url: 'https://github.com/alice/my-site' },
    });

    const result = await createGitHubRepository('/proj', 'my-site', true);

    expect(publish).toHaveBeenCalledWith({
      projectPath: '/proj',
      repoName: 'my-site',
      isPrivate: true,
    });
    expect(result).toEqual({ ok: true, value: 'https://github.com/alice/my-site' });
  });

  test('forwards an IPC failure', async () => {
    publish.mockResolvedValue({
      ok: false,
      error: { code: 'git/unknown', message: 'gh not installed' },
    });

    const result = await createGitHubRepository('/proj', 'x', false);

    expect(result).toEqual({
      ok: false,
      error: { code: 'git/unknown', message: 'gh not installed' },
    });
  });
});

describe('runGitPublishWorkflow', () => {
  test('rejects an empty repo name without touching git', async () => {
    const result = await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: '   ',
      isPrivate: true,
      isRepo: true,
      dirty: false,
      branch: 'main',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/name/i);
    expect(commit).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  test('rejects when the project is not a git repo', async () => {
    const result = await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: true,
      isRepo: false,
      dirty: false,
      branch: 'main',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/git/i);
    expect(publish).not.toHaveBeenCalled();
  });

  test('auto-commits a dirty tree before creating the repo', async () => {
    const steps: string[] = [];
    commit.mockResolvedValue({ ok: true, value: { ok: true } });
    publish.mockResolvedValue({
      ok: true,
      value: { ok: true, url: 'https://github.com/alice/site' },
    });

    const result = await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: true,
      isRepo: true,
      dirty: true,
      branch: 'main',
      onStep: (s) => steps.push(s),
    });

    expect(commit).toHaveBeenCalledWith({
      projectPath: '/proj',
      message: 'Update from AtomCrafter',
    });
    expect(publish).toHaveBeenCalled();
    expect(steps).toEqual(['Committing changes…', 'Creating repository and pushing…']);
    expect(result).toEqual({ ok: true, value: 'https://github.com/alice/site' });
  });

  test('auto-commits when the branch has no commits yet', async () => {
    commit.mockResolvedValue({ ok: true, value: { ok: true } });
    publish.mockResolvedValue({
      ok: true,
      value: { ok: true, url: 'https://github.com/alice/site' },
    });

    await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: false,
      isRepo: true,
      dirty: false,
      branch: '(no commits yet)',
    });

    expect(commit).toHaveBeenCalledWith({
      projectPath: '/proj',
      message: 'Initial commit from AtomCrafter',
    });
    expect(publish).toHaveBeenCalledWith({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: false,
    });
  });

  test('skips commit when the tree is clean with commits', async () => {
    publish.mockResolvedValue({
      ok: true,
      value: { ok: true, url: 'https://github.com/alice/site' },
    });

    const result = await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: true,
      isRepo: true,
      dirty: false,
      branch: 'main',
    });

    expect(commit).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, value: 'https://github.com/alice/site' });
  });

  test('surfaces a commit failure without publishing', async () => {
    commit.mockResolvedValue({
      ok: false,
      error: { code: 'git/unknown', message: 'nothing to commit' },
    });

    const result = await runGitPublishWorkflow({
      projectPath: '/proj',
      repoName: 'site',
      isPrivate: true,
      isRepo: true,
      dirty: true,
      branch: 'main',
    });

    expect(result).toEqual({
      ok: false,
      error: { code: 'git/unknown', message: 'nothing to commit' },
    });
    expect(publish).not.toHaveBeenCalled();
  });
});
