// consumer: editor session — History panel actions: open, restore, switch, merge, delete (#706)
//
// Each action flushes or reloads around the git call so the canvas always
// shows what is on disk afterwards. Merge conflicts hand off to the merge
// modal through the git store.

import { useCallback, type RefObject } from "react";
import { ipc } from "../../platform/ipc";
import { confirmDialog } from "../../primitives/ui/ConfirmDialog.jsx";
import { cleanError } from "../../app/cleanError.js";
import { mergeBranchAction, deleteBranchAction, type MergeConflictPayload } from "./gitActions.js";
import { useGitStore, selectGitInfo } from "../../client/git/useGitStore.ts";
import { usePageStore } from "../../client/page/usePageStore";
import type { WireConflictResult, WireMergeClash } from "./gitConflictModel.ts";
import type { ScanPage } from "../../page/use-cases/pageCrud.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function isWireMergeClash(value: unknown): value is WireMergeClash {
  if (!value || typeof value !== "object") return false;
  return typeof Reflect.get(value, "path") === "string";
}

/** Narrow a merge result to the conflict shape the merge modal renders, or null if it is not one. */
export function asWireConflict(value: MergeConflictPayload): WireConflictResult | null {
  if (value.conflicted !== true) return null;
  if (typeof value.branch !== "string" || typeof value.from !== "string") return null;
  const filesUnknown: unknown = Reflect.get(value, "files");
  if (!Array.isArray(filesUnknown)) return null;
  const files: WireMergeClash[] = [];
  for (const item of filesUnknown) {
    if (!isWireMergeClash(item)) return null;
    files.push(item);
  }
  const result: WireConflictResult = {
    ok: false,
    conflicted: true,
    branch: value.branch,
    from: value.from,
    files,
  };
  if (value.deleteAfter === true) result.deleteAfter = true;
  return result;
}

export type HistoryActionsDeps = {
  projectRef: RefObject<{ path: string } | null>;
  showToast: (msg: string, kind?: string) => void;
  setBusy: (msg: string | null) => void;
  flushSave: () => Promise<void>;
  reloadFromDisk: () => Promise<void>;
  refreshGit: () => Promise<unknown>;
  selectPage: (page: ScanPage) => unknown;
};

type Commit = { hash: string; subject: string };

export function useHistoryActions({
  projectRef,
  showToast,
  setBusy,
  flushSave,
  reloadFromDisk,
  refreshGit,
  selectPage,
}: HistoryActionsDeps) {
  const pages = usePageStore((s) => s.scan.pages);
  const gitInfo = useGitStore(selectGitInfo);
  const projectPath = () => projectRef.current?.path ?? "";

  const openHistoryFile = useCallback((f: { path: string }) => {
    const page = pages.find((p) => p.path.endsWith(f.path));
    if (page) void selectPage(page);
    else showToast(`${f.path} isn't a page — nothing to open on the canvas.`, "info");
  }, [pages, selectPage, showToast]);

  const restoreHistoryFile = async (commit: Commit, file: { path: string; label: string }) => {
    if (!(await confirmDialog({ title: `Put ${file.label} back?`, body: `It goes back to how it was in "${commit.subject}", and lands as an unsaved change — so you can look at it and undo it like any other edit.`, confirmLabel: "Put it back" }))) return;
    try {
      const r = await ipc.git.restoreFile({ projectPath: projectPath(), ref: commit.hash, path: file.path });
      if (!r.ok) throw new Error(r.error.message);
      const restored = isRecord(r.value) ? r.value : null;
      if (restored?.["missing"] === true) {
        showToast(typeof restored["message"] === "string" ? restored["message"] : "Could not restore that file", "error");
        return;
      }
      await reloadFromDisk();
      showToast(`${file.label} is back to how it was`, "success");
    } catch (err) {
      showToast(cleanError(err), "error");
    }
  };

  const restoreHistoryProject = async (commit: Commit) => {
    if (!(await confirmDialog({ title: `Take everything back to "${commit.subject}"?`, body: "Anything you haven't saved is put aside first, so nothing is lost. Your saved history stays exactly as it is — this lands as a set of unsaved changes you can look over, keep, or undo.", confirmLabel: "Take it back" }))) return;
    setBusy("Going back…");
    try {
      const r = await ipc.git.restoreProject({ projectPath: projectPath(), ref: commit.hash });
      if (!r.ok) throw new Error(r.error.message);
      const restored = isRecord(r.value) ? r.value : null;
      await refreshGit();
      await reloadFromDisk();
      showToast(restored?.["parked"] ? "The project is back — your unsaved work is waiting on this branch" : "The project is back to how it was", "success");
    } catch (err) {
      showToast(cleanError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const switchHistoryBranch = async (b: string) => {
    try {
      await flushSave();
      const r = await ipc.git.checkout({ projectPath: projectPath(), branch: b });
      if (!r.ok) throw new Error(r.error.message);
      if (r.value?.blocked) {
        useGitStore.getState().setBranchSwitch({ from: gitInfo?.branch || "this branch", branch: b, files: r.value.files || [] });
        return;
      }
      await refreshGit();
      await reloadFromDisk();
      showToast(r.value?.restored ? `Picked your changes back up on ${b}` : `Switched to ${b}`, "success");
    } catch (err) {
      showToast(cleanError(err), "error");
    }
  };

  const mergeHistoryBranch = (b: string) =>
    mergeBranchAction({
      projectPath: projectPath(),
      branch: b,
      into: gitInfo?.branch || "",
      trunk: gitInfo?.trunk ?? null,
      run: (fn) =>
        fn()
          .then(async () => { await refreshGit(); await reloadFromDisk(); })
          .catch((err) => showToast(cleanError(err), "error")),
      showToast,
      onConflict: (r) => {
        const wire = asWireConflict(r);
        if (wire) useGitStore.getState().setMergeConflict(wire);
      },
    });

  const deleteHistoryBranch = (b: string) =>
    deleteBranchAction({
      projectPath: projectPath(),
      branch: b,
      parked: (gitInfo?.parked || []).includes(b),
      run: (fn) => fn().then(refreshGit).catch((err) => showToast(cleanError(err), "error")),
      showToast,
    });

  return {
    openHistoryFile,
    restoreHistoryFile,
    restoreHistoryProject,
    switchHistoryBranch,
    mergeHistoryBranch,
    deleteHistoryBranch,
  };
}
