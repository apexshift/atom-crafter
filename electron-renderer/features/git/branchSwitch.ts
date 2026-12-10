// Follow-ups after a branch switch was refused because uncommitted work
// cannot come along. Both the chip and History ask the same two questions,
// so the git sequence lives here once.
//
// Leave-here parks the work against the branch being left (a tagged stash
// restored when that branch is opened again). That is the only way the switch
// can proceed when git refused an overwrite — the working tree cannot stay
// dirty on the branch you are leaving while another branch is checked out in
// the same worktree. Commit-first records the work on the current branch, then
// switches cleanly. Neither path force-checks out.

import { ipc } from '../../platform/ipc';

export async function leaveChangesAndSwitch(projectPath: string, branch: string) {
  const checkoutResult = await ipc.git.checkout({
    projectPath,
    branch,
    parkFirst: true,
  });
  if (!checkoutResult.ok) throw new Error(checkoutResult.error.message);
  return checkoutResult.value;
}

export async function commitThenSwitch(
  projectPath: string,
  branch: string,
  message: string,
) {
  const commitResult = await ipc.git.commit({ projectPath, message });
  if (!commitResult.ok) throw new Error(commitResult.error.message);
  const checkoutResult = await ipc.git.checkout({ projectPath, branch });
  if (!checkoutResult.ok) throw new Error(checkoutResult.error.message);
  return checkoutResult.value;
}
