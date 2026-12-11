// consumer: compositor hook — preview start, diagnose, log, URL navigation (#699)
import { useCallback, useRef } from 'react';
import { useSubscription } from '../framework';
import { ipc } from '../platform/ipc.ts';
import { usePageStore } from '../client/page/usePageStore.ts';
import { useWorkspaceStore } from '../client/workspace/useWorkspaceStore.ts';
import { diagnoseDev, startPreview, subscribeDevEvents } from './devServer.ts';
import { goToUrl as goToUrlAction } from './goToUrl.ts';

type ShowToastFn = (msg: string, kind?: string) => void;

function workspaceActions() {
  const s = useWorkspaceStore.getState();
  return {
    setDevStatus: s.setDevStatus,
    setDevUrl: s.setDevUrl,
    setTrailingSlash: s.setTrailingSlash,
    setDevLog: s.setDevLog,
    setDevDiag: s.setDevDiag,
    setBusy: s.setBusy,
    appendDevLog: s.appendDevLog,
  };
}

export function useDevServer({ showToast, selectPage }: {
  showToast: ShowToastFn;
  selectPage: (page: { path: string; name: string; route: string }) => Promise<void>;
}): {
  startPreview: (projectPath: string) => Promise<void>;
  goToUrl: (typed: string) => void;
} {
  const diagnose = useCallback(() => {
    void diagnoseDev({
      getProjectPath: () => usePageStore.getState().project?.path,
      diagnose: (p) => ipc.dev.diagnose(p),
      setDevDiag: (diag) => useWorkspaceStore.getState().setDevDiag(diag),
    });
  }, []);

  useSubscription(() => subscribeDevEvents(ipc.dev, { workspace: workspaceActions(), diagnose }), [diagnose]);

  const start = useCallback(
    (projectPath: string) =>
      startPreview(
        {
          startServer: (p) => ipc.dev.startServer(p),
          diagnose,
          showToast,
          refreshThumb: (payload) => {
            void ipc.recents.refreshThumb(payload);
          },
          workspace: workspaceActions(),
        },
        projectPath,
      ),
    [diagnose, showToast],
  );

  const selectPageRef = useRef(selectPage);
  selectPageRef.current = selectPage;

  const goToUrl = useCallback(
    (typed: string) => {
      const pages = usePageStore.getState().scan.pages;
      goToUrlAction(
        {
          pages,
          selectPage: (page) => {
            void selectPageRef.current(page);
          },
          showToast: (msg, kind) => showToast(msg, kind),
          setUrlDraft: (draft) => useWorkspaceStore.getState().setUrlDraft(draft),
        },
        typed,
      );
    },
    [showToast],
  );

  return { startPreview: start, goToUrl };
}
