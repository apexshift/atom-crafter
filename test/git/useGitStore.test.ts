// Unit tests for useGitStore — branch/status mutations, preview commit/exit, conflict state.

import { beforeEach, describe, test, expect } from 'vitest';
import { useGitStore } from '../../electron-renderer/client/git/useGitStore.ts';

function reset() {
  useGitStore.setState({
    gitInfo: null,
    previewRef: null,
    previewInfo: null,
    commitRequest: 0,
    mergeConflict: null,
    branchSwitch: null,
    branchSwitchBusy: null,
  });
}

beforeEach(reset);

describe('useGitStore — branch / status', () => {
  test('initial state has no git info', () => {
    expect(useGitStore.getState().gitInfo).toBeNull();
  });

  test('setGitInfo stores branch and dirty flag', () => {
    useGitStore.getState().setGitInfo({
      isRepo: true,
      branch: 'main',
      dirty: false,
    });
    const s = useGitStore.getState();
    expect(s.gitInfo?.branch).toBe('main');
    expect(s.gitInfo?.dirty).toBe(false);
  });

  test('setGitInfo can clear to null', () => {
    useGitStore.getState().setGitInfo({ isRepo: true, branch: 'main' });
    useGitStore.getState().setGitInfo(null);
    expect(useGitStore.getState().gitInfo).toBeNull();
  });

  test('setGitInfo reflects dirty status', () => {
    useGitStore.getState().setGitInfo({ isRepo: true, dirty: true });
    expect(useGitStore.getState().gitInfo?.dirty).toBe(true);
  });

  test('bumpCommitRequest increments on each call', () => {
    useGitStore.getState().bumpCommitRequest();
    useGitStore.getState().bumpCommitRequest();
    expect(useGitStore.getState().commitRequest).toBe(2);
  });
});

describe('useGitStore — commit preview / exit', () => {
  test('initial preview state is null', () => {
    const s = useGitStore.getState();
    expect(s.previewRef).toBeNull();
    expect(s.previewInfo).toBeNull();
  });

  test('setPreviewRef records the commit SHA', () => {
    useGitStore.getState().setPreviewRef('abc123');
    expect(useGitStore.getState().previewRef).toBe('abc123');
  });

  test('setPreviewInfo stores url and metadata', () => {
    useGitStore.getState().setPreviewInfo({
      url: 'http://localhost:4322',
      subject: 'Fix the bug',
      when: 1700000000,
    });
    const info = useGitStore.getState().previewInfo;
    expect(info?.url).toBe('http://localhost:4322');
    expect(info?.subject).toBe('Fix the bug');
    expect(info?.when).toBe(1700000000);
  });

  test('exiting preview clears ref and info', () => {
    useGitStore.getState().setPreviewRef('abc123');
    useGitStore.getState().setPreviewInfo({ url: 'http://localhost:4322' });
    useGitStore.getState().setPreviewRef(null);
    useGitStore.getState().setPreviewInfo(null);
    const s = useGitStore.getState();
    expect(s.previewRef).toBeNull();
    expect(s.previewInfo).toBeNull();
  });
});

describe('useGitStore — conflict state', () => {
  test('initial conflict is null', () => {
    expect(useGitStore.getState().mergeConflict).toBeNull();
  });

  test('setMergeConflict stores the conflict result', () => {
    useGitStore.getState().setMergeConflict({
      ok: false,
      conflicted: true,
      branch: 'feature/x',
      from: 'main',
      files: [],
    });
    const c = useGitStore.getState().mergeConflict;
    expect(c?.branch).toBe('feature/x');
    expect(c?.from).toBe('main');
  });

  test('setMergeConflict can clear to null', () => {
    useGitStore.getState().setMergeConflict({
      ok: false, conflicted: true, branch: 'a', from: 'b', files: [],
    });
    useGitStore.getState().setMergeConflict(null);
    expect(useGitStore.getState().mergeConflict).toBeNull();
  });
});

describe('useGitStore — branch switching', () => {
  test('initial branch switch state is null', () => {
    const s = useGitStore.getState();
    expect(s.branchSwitch).toBeNull();
    expect(s.branchSwitchBusy).toBeNull();
  });

  test('setBranchSwitch stores the pending switch', () => {
    useGitStore.getState().setBranchSwitch({
      from: 'main',
      branch: 'feature/y',
      files: ['electron-renderer/app/App.tsx'],
    });
    const sw = useGitStore.getState().branchSwitch;
    expect(sw?.branch).toBe('feature/y');
    expect(sw?.files).toHaveLength(1);
  });

  test('setBranchSwitchBusy records the in-flight branch name', () => {
    useGitStore.getState().setBranchSwitchBusy('feature/y');
    expect(useGitStore.getState().branchSwitchBusy).toBe('feature/y');
  });

  test('clearing branch switch resets to null', () => {
    useGitStore.getState().setBranchSwitch({ from: 'main', branch: 'x', files: [] });
    useGitStore.getState().setBranchSwitchBusy('x');
    useGitStore.getState().setBranchSwitch(null);
    useGitStore.getState().setBranchSwitchBusy(null);
    const s = useGitStore.getState();
    expect(s.branchSwitch).toBeNull();
    expect(s.branchSwitchBusy).toBeNull();
  });
});
