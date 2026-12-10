// consumer: git state — branch/status, commit preview, merge conflict, branch switching.
import { create } from 'zustand';
import type { GitInfo } from '../../platform/ipc.ts';
import type { WireConflictResult } from '../../features/git/gitConflictModel.ts';

export type { GitInfo };

export type PreviewInfo = {
  url: string;
  subject?: string;
  when?: string | number;
};

export type BranchSwitch = { from: string; branch: string; files: string[] };

export interface GitStore {
  gitInfo: GitInfo | null;
  previewRef: string | null;
  previewInfo: PreviewInfo | null;
  commitRequest: number;
  mergeConflict: WireConflictResult | null;
  branchSwitch: BranchSwitch | null;
  branchSwitchBusy: string | null;

  setGitInfo: (info: GitInfo | null) => void;
  setPreviewRef: (ref: string | null) => void;
  setPreviewInfo: (info: PreviewInfo | null) => void;
  bumpCommitRequest: () => void;
  setMergeConflict: (conflict: WireConflictResult | null) => void;
  setBranchSwitch: (sw: BranchSwitch | null) => void;
  setBranchSwitchBusy: (name: string | null) => void;
}

export const useGitStore = create<GitStore>((set) => ({
  gitInfo: null,
  previewRef: null,
  previewInfo: null,
  commitRequest: 0,
  mergeConflict: null,
  branchSwitch: null,
  branchSwitchBusy: null,

  setGitInfo: (info) => set({ gitInfo: info }),
  setPreviewRef: (ref) => set({ previewRef: ref }),
  setPreviewInfo: (info) => set({ previewInfo: info }),
  bumpCommitRequest: () => set((s) => ({ commitRequest: s.commitRequest + 1 })),
  setMergeConflict: (conflict) => set({ mergeConflict: conflict }),
  setBranchSwitch: (sw) => set({ branchSwitch: sw }),
  setBranchSwitchBusy: (name) => set({ branchSwitchBusy: name }),
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectGitInfo = (s: GitStore) => s.gitInfo;
export const selectPreviewRef = (s: GitStore) => s.previewRef;
export const selectPreviewInfo = (s: GitStore) => s.previewInfo;
export const selectCommitRequest = (s: GitStore) => s.commitRequest;
export const selectMergeConflict = (s: GitStore) => s.mergeConflict;
export const selectBranchSwitch = (s: GitStore) => s.branchSwitch;
export const selectBranchSwitchBusy = (s: GitStore) => s.branchSwitchBusy;
