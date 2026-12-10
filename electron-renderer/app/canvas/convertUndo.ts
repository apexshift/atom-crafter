// consumer: createComponentFromSelection (useCanvasActionHandlers) — binds the
// #724 file-safe convert undo (page/use-cases/componentFileUndo) to the real
// page repo, usage scan and rescan. Singleton wiring lives here, not in use-cases.
import { ipc } from '../../platform/ipc';
import { pageRepo } from '../../platform/pageRepo';
import { usePageStore } from '../../client/page/usePageStore';
import { withComponentFile } from '../../features/pages/use-cases/componentFileUndo.ts';
import type { UndoExtender } from '../../../engine/page/history.ts';
import type { Toast } from '../../../engine/page/pageModel.ts';

export type { UndoExtender };

// The IPC result is validated, not trusted: `text` is checked before use.
type Created = { path: string; rel?: unknown; text?: unknown };

/**
 * The `extendUndo` for convert's markup edit, so one step also covers the
 * created file. Without the written text we can't tell whether the file is
 * still ours, so convert stays markup-only and the file always stays.
 */
export function convertUndoFor(
  created: Created,
  ctx: { name: string; hostPath: string; projectPath: string | undefined; showToast: (msg: string, kind: Toast['kind']) => void },
): UndoExtender | undefined {
  const { text } = created;
  if (typeof text !== 'string') return undefined;
  const { name, hostPath, projectPath, showToast } = ctx;
  const deps = {
    pageRepo,
    usage: (req: { name: string; exclude: string }) => ipc.component.usage({ projectPath, ...req }),
    showToast,
    rescan: async () => {
      if (projectPath) await usePageStore.getState().rescan(projectPath);
    },
  };
  const file = {
    path: created.path,
    rel: typeof created.rel === 'string' ? created.rel : created.path,
    name,
    text,
    hostPath,
  };
  return (edit) => withComponentFile(deps, file, { ...edit, label: `convert to <${name}>` });
}
