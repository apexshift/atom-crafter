// consumer: git IPC effects — refreshGit, previewCommit, exitCommitPreview effects mounted once by App.tsx.
// Kept separate from useGitStore so the store itself imports no other store.
import { useCallback, useEffect } from 'react';
import { ipc } from '../ipc/ipc.ts';
import { cleanError } from '../shell/cleanError.ts';
import { useGitStore } from './useGitStore.ts';
import type { ProjectRef } from '../page/usePageStore.ts';

type ShowToastFn = (msg: string, kind?: string) => void;
type SetBusyFn = (msg: string | null) => void;

function isRecord(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === 'object';
}

export function useGitSync({
  project,
  refreshKey,
  showToast,
  setBusy,
}: {
  project: ProjectRef | null;
  refreshKey: number;
  showToast: ShowToastFn;
  setBusy: SetBusyFn;
}) {
  const { setGitInfo, setPreviewRef, setPreviewInfo } = useGitStore();

  const refreshGit = useCallback(async () => {
    if (!project) return null;
    const r = await ipc.git.info(project.path);
    const info = r.ok ? r.value : null;
    setGitInfo(info);
    return info;
  }, [project, setGitInfo]);

  const previewCommit = useCallback(
    async (commit: { hash: string; subject?: string; when?: string | number }) => {
      if (!project) return;
      setBusy('Getting that version ready…');
      try {
        const r = await ipc.preview.atCommit({
          projectPath: project.path,
          ref: commit.hash,
        });
        if (!r.ok) throw new Error(r.error.message);
        setPreviewRef(commit.hash);
        const previewVal = isRecord(r.value) ? r.value : {};
        const info: import('./useGitStore.ts').PreviewInfo = {
          url: typeof previewVal['url'] === 'string' ? previewVal['url'] : '',
          ...(commit.subject !== undefined && { subject: commit.subject }),
          ...(commit.when !== undefined && { when: commit.when }),
        };
        setPreviewInfo(info);
      } catch (err) {
        showToast(cleanError(err), 'error');
      } finally {
        setBusy(null);
      }
    },
    [project, setBusy, setPreviewRef, setPreviewInfo, showToast],
  );

  const exitCommitPreview = useCallback(async () => {
    setPreviewRef(null);
    setPreviewInfo(null);
    if (project) await ipc.preview.stop({ projectPath: project.path });
  }, [project, setPreviewRef, setPreviewInfo]);

  useEffect(() => {
    refreshGit();
  }, [refreshGit, refreshKey]);

  // Stop any running preview server when the project unmounts.
  useEffect(() => {
    if (!project) return undefined;
    return () => {
      ipc.preview.stop({ projectPath: project.path });
    };
  }, [project?.path]);

  return { refreshGit, previewCommit, exitCommitPreview };
}
