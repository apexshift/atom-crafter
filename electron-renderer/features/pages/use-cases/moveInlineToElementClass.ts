import { applyElementClassEdit } from '../../../../engine/page/elementClassEdit.ts';
import { ELEMENT_STYLESHEET_REL, isElementStylesheetPath } from '../../../../shared/cascadeLayers.ts';
import type { PageModel } from '../../../../engine/page/pageModel.ts';
import type { ApplyMutation } from '../usePageModel.ts';
import type { SheetText } from './elementClassSheets.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';

export type MoveInlineToElementClassDeps = {
  applyMutation: ApplyMutation;
  readStyleSheets: () => Promise<readonly SheetText[]>;
  commitSheetEdits: (
    before: readonly SheetText[],
    after: readonly SheetText[],
  ) => Promise<UndoExtender | undefined>;
  projectPath?: string | undefined;
};

export async function moveInlineToElementClass(
  deps: MoveInlineToElementClassDeps,
  ctx: { model: PageModel; nodeId: string },
): Promise<void> {
  if (!ctx.nodeId) return;
  const sheets = [...(await deps.readStyleSheets())];
  if (!sheets.some((sheet) => isElementStylesheetPath(sheet.path))) {
    const root = deps.projectPath?.replace(/[/\\]+$/, '');
    if (!root) return;
    sheets.push({ path: `${root}/${ELEMENT_STYLESHEET_REL}`, css: '' });
  }
  const edit = { type: 'move-inline-to-element-class' as const, nodeId: ctx.nodeId };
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
      label: 'Move inline style to element class',
      immediate: true,
      ...(extendUndo ? { extendUndo } : {}),
    },
  );
}
