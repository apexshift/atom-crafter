import { renameClassInPage } from '../../../../engine/page/elementClasses.ts';
import type { ApplyMutation } from '../usePageModel.ts';

export type RenameClassDeps = {
  applyMutation: ApplyMutation;
  renameOnDisk: (from: string, to: string) => Promise<boolean>;
  refresh: () => Promise<void>;
};

export async function renameClass(deps: RenameClassDeps, { from, to }: { from: string; to: string }): Promise<boolean> {
  if (!(await deps.renameOnDisk(from, to))) return false;
  deps.applyMutation((model) => ({ model: renameClassInPage(model, from, to) }), {
    label: `Rename .${from} to .${to}`,
    immediate: true,
    extendUndo: (edit) => ({
      ...edit,
      undo: async () => {
        await edit.undo();
        await deps.renameOnDisk(to, from);
        await deps.refresh();
      },
      redo: async () => {
        await edit.redo();
        await deps.renameOnDisk(from, to);
        await deps.refresh();
      },
    }),
  });
  await deps.refresh();
  return true;
}
