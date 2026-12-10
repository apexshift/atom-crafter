// Publish-to-GitHub orchestration (#271). The modal owns UI phase/auth; this
// module owns validate → optional auto-commit → `gh repo create` via IPC.

import { ipc, type IpcError, type Result } from '../../platform/ipc';

export type PublishWorkflowInput = {
  projectPath: string;
  repoName: string;
  isPrivate: boolean;
  isRepo: boolean;
  dirty: boolean;
  branch: string;
  onStep?: (step: string) => void;
};

const INITIAL_COMMIT_MESSAGE = 'Initial commit from AtomCrafter';
const UPDATE_COMMIT_MESSAGE = 'Update from AtomCrafter';

/** Lowercase kebab slug for a GitHub repo name. Strips leading/trailing hyphens. */
export function slugifyRepoName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Thin wrapper around `git:publish` that returns the repo URL as the Result value. */
export async function createGitHubRepository(
  projectPath: string,
  repoName: string,
  isPrivate: boolean,
): Promise<Result<string, IpcError>> {
  const result = await ipc.git.publish({ projectPath, repoName, isPrivate });
  if (!result.ok) return result;
  return { ok: true, value: result.value?.url || '' };
}

export async function runGitPublishWorkflow(
  input: PublishWorkflowInput,
): Promise<Result<string, IpcError>> {
  const repoName = input.repoName.trim();
  if (!repoName) {
    return {
      ok: false,
      error: { code: 'git/unknown', message: 'Repository name is required.' },
    };
  }
  if (!input.isRepo) {
    return {
      ok: false,
      error: {
        code: 'git/unknown',
        message: 'Initialize a git repository before publishing to GitHub.',
      },
    };
  }

  const noCommitsYet = input.branch === '(no commits yet)';
  const needsCommit = input.dirty || noCommitsYet;
  if (needsCommit) {
    input.onStep?.('Committing changes…');
    const commitResult = await ipc.git.commit({
      projectPath: input.projectPath,
      message: noCommitsYet ? INITIAL_COMMIT_MESSAGE : UPDATE_COMMIT_MESSAGE,
    });
    if (!commitResult.ok) return commitResult;
  }

  input.onStep?.('Creating repository and pushing…');
  return createGitHubRepository(input.projectPath, repoName, input.isPrivate);
}
