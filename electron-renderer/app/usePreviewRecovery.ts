// consumer: compositor hook — recover the canvas after a compile error (#699)
import { MSG } from '../../shared/canvasProtocol.ts';
import type { RefObject } from 'react';
import { useSubscription } from '../framework';
import { tellCanvas } from './canvas/canvasQuery.js';
import { useCanvasStore } from '../client/canvas/useCanvasStore.ts';
import { ipc } from '../platform/ipc.ts';
import { pageRepo } from '../platform/pageRepo.ts';
import { selectDevUrl, useWorkspaceStore } from '../client/workspace/useWorkspaceStore.ts';
import { attachPreviewRecovery } from './previewRecovery.ts';

export function usePreviewRecovery(livePathRef: RefObject<string | null>): void {
  // The route is read through `livePathRef` rather than named as a dependency:
  // it is assigned far below this hook in the compositor, so a dep array
  // mentioning it reads it before its declaration and the whole app throws
  // (see test/shell/app-renders.test.ts). The ref is current by the time a probe
  // actually runs, and the watch has no reason to be rebuilt just because
  // the route changed.
  const devUrl = useWorkspaceStore(selectDevUrl);
  useSubscription(() => {
    return attachPreviewRecovery({
      devUrl,
      getLivePath: () => livePathRef.current,
      canProbe: () => ipc.dev.canProbe(),
      probePage: (url) => ipc.dev.probePage(url),
      onRecover: () => useCanvasStore.getState().setRefreshKey((k) => k + 1),
      onMaybeChanged: (cb) => pageRepo.onMaybeChanged(cb),
      onExternalWrite: () => tellCanvas({ type: MSG.patchNow }),
      onStylesWrite: () => tellCanvas({ type: MSG.reloadStyles }),
    });
  }, [devUrl, livePathRef]);
}
