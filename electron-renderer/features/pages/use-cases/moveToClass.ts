import { applyElementClassEdit } from '../../../../engine/page/elementClassEdit.ts';
import { isElementStylesheetPath } from '../../../../shared/cascadeLayers.ts';
import { isElementClass } from '../../../../shared/elementClass.ts';
import { isClassIdentifier } from '../../../../shared/classRename.ts';
import type { PageModel } from '../../../../engine/page/pageModel.ts';
import type { ApplyMutation } from '../usePageModel.ts';
import type { SheetText } from './elementClassSheets.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';

export type MoveToClassDeps = {
  applyMutation: ApplyMutation;
  readStyleSheets: () => Promise<readonly SheetText[]>;
  commitSheetEdits: (
    before: readonly SheetText[],
    after: readonly SheetText[],
  ) => Promise<UndoExtender | undefined>;
};

export async function moveToClass(
  deps: MoveToClassDeps,
  ctx: { model: PageModel; nodeId: string; className: string; surface?: string },
): Promise<void> {
  const to = ctx.className.trim().replace(/^\./, '');
  if (!ctx.nodeId || !isClassIdentifier(to) || isElementClass(to)) return;
  const sheets = await deps.readStyleSheets();
  const surface = ctx.surface ?? sheets.find((sheet) => !isElementStylesheetPath(sheet.path))?.path;
  if (!surface) return;
  const edit = { type: 'move-to-class' as const, nodeId: ctx.nodeId, className: to, surface };
  const planned = applyElementClassEdit({ model: ctx.model, stylesheets: sheets, edit });
  if (planned.model === ctx.model && planned.stylesheets === sheets) return;
  const extendUndo = await deps.commitSheetEdits(sheets, planned.stylesheets);
  deps.applyMutation(
    (live) => {
      const result =
        live === ctx.model
          ? planned
          : applyElementClassEdit({ model: live, stylesheets: sheets, edit });
      return {
        model: result.model,
        ...(result.notice ? { toast: { msg: result.notice, kind: 'info' as const } } : {}),
      };
    },
    {
      label: `Move styles to .${to}`,
      immediate: true,
      ...(extendUndo ? { extendUndo } : {}),
    },
  );
}
