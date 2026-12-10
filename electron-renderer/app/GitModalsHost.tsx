// consumer: editor shell — git modal host: merge conflicts and the branch-switch question (#706)
import React from "react";
import MergeConflictModal from "../features/git/MergeConflictModal.tsx";
import SwitchBranchModal from "../features/git/SwitchBranchModal.tsx";
import { leaveChangesAndSwitch, commitThenSwitch } from "../features/git/branchSwitch.ts";
import { tidyUp } from "../features/git/gitActions.js";
import { useGitStore } from "../client/git/useGitStore.ts";
import { ipc, type GitResolveMergeRequest } from "../platform/ipc";
import { cleanError } from "./cleanError.js";
import type { ConflictChoices } from "../features/git/gitConflictModel.ts";

function asResolveMergeChoices(
  choices: ConflictChoices,
): GitResolveMergeRequest["choices"] {
  if (choices == null) throw new Error("Invalid merge choice");
  if (typeof choices !== "object") throw new Error("Invalid merge choice");
  if (Array.isArray(choices)) throw new Error("Invalid merge choice");
  for (const value of Object.values(choices)) {
    if (value === "ours" || value === "theirs") continue;
    if (Array.isArray(value)) continue;
    throw new Error("Invalid merge choice");
  }
  return choices as GitResolveMergeRequest["choices"];
}

const git = () => useGitStore.getState();

export type GitModalsHostProps = {
  projectPath: string;
  showToast: (msg: string, kind?: string) => void;
  flushSave: () => Promise<void>;
  refreshGit: () => Promise<unknown>;
  reloadFromDisk: () => Promise<void>;
};

export function GitModalsHost({ projectPath, showToast, flushSave, refreshGit, reloadFromDisk }: GitModalsHostProps) {
  const mergeConflict = useGitStore((s) => s.mergeConflict);
  const branchSwitch = useGitStore((s) => s.branchSwitch);
  const branchSwitchBusy = useGitStore((s) => s.branchSwitchBusy);

  const afterGitChange = async () => {
    await refreshGit();
    await reloadFromDisk();
  };

  return (
    <>
      {mergeConflict && (
        <MergeConflictModal
          conflict={mergeConflict}
          onCancel={() => git().setMergeConflict(null)}
          onResolve={async (choices) => {
            try {
              const resolveResult = await ipc.git.resolveMerge({
                projectPath,
                branch: mergeConflict.branch,
                choices: asResolveMergeChoices(choices),
              });
              if (!resolveResult.ok) throw new Error(resolveResult.error.message);
              const r = resolveResult.value;
              if (mergeConflict.deleteAfter) {
                await tidyUp({ projectPath, branch: mergeConflict.branch, into: r.into || "", changed: true, showToast });
              } else {
                showToast(`Merged ${mergeConflict.branch} into ${r.into}`, "success");
              }
              git().setMergeConflict(null);
              await afterGitChange();
            } catch (err) {
              showToast(cleanError(err), "error");
            }
          }}
        />
      )}
      {branchSwitch && (
        <SwitchBranchModal
          from={branchSwitch.from}
          to={branchSwitch.branch}
          files={branchSwitch.files}
          busy={branchSwitchBusy}
          onCancel={() => {
            if (!branchSwitchBusy) git().setBranchSwitch(null);
          }}
          onLeaveHere={async () => {
            // Park on the branch being left so the work comes back when that
            // branch is opened again — never carried onto the destination.
            const { from, branch: to } = branchSwitch;
            git().setBranchSwitchBusy("Switching…");
            try {
              await flushSave();
              const r = await leaveChangesAndSwitch(projectPath, to);
              git().setBranchSwitch(null);
              await afterGitChange();
              if (r?.error) showToast(r.error, "error");
              else if (r?.restored) showToast(`Picked your changes back up on ${to}`, "success");
              else showToast(`On ${to} — your changes are waiting on ${from}`, "success");
            } catch (err) {
              showToast(cleanError(err), "error");
            } finally {
              git().setBranchSwitchBusy(null);
            }
          }}
          onCommitFirst={async (message) => {
            const { from, branch: to } = branchSwitch;
            git().setBranchSwitchBusy("Committing…");
            try {
              await flushSave();
              await commitThenSwitch(projectPath, to, message);
              git().setBranchSwitch(null);
              await afterGitChange();
              showToast(`Committed to ${from}, now on ${to}`, "success");
            } catch (err) {
              showToast(cleanError(err), "error");
            } finally {
              git().setBranchSwitchBusy(null);
            }
          }}
        />
      )}
    </>
  );
}
