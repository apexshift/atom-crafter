import {
  applyElementClassEdit,
  type ElementClassEdit,
  type ElementClassMutation,
} from '../../../../engine/page/elementClassEdit.ts';
import type { PageModel } from '../../../../engine/page/pageModel.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';
import { type SheetText } from './elementClassSheets.ts';

export type ElementClassSheetDeps = {
  readElementSheets?: () => Promise<readonly SheetText[]>;
  commitSheetEdits?: (
    before: readonly SheetText[],
    after: readonly SheetText[],
  ) => Promise<UndoExtender | undefined>;
};

type Tape = { random: () => number; rewind: () => void };

function tapeOf(random: () => number = Math.random): Tape {
  const draws: number[] = [];
  let cursor = 0;
  return {
    random: () => {
      const saved = draws[cursor];
      if (saved !== undefined) {
        cursor += 1;
        return saved;
      }
      const value = random();
      draws.push(value);
      cursor += 1;
      return value;
    },
    rewind: () => {
      cursor = 0;
    },
  };
}

export async function planCopiedClasses(
  deps: ElementClassSheetDeps,
  model: PageModel,
  edit: ElementClassEdit,
  taken?: ReadonlySet<string>,
): Promise<{ apply: (live: PageModel) => ElementClassMutation; extendUndo: UndoExtender | undefined }> {
  const sheets = (await deps.readElementSheets?.()) ?? [];
  const tape = tapeOf();
  const planned = applyElementClassEdit({
    model,
    stylesheets: sheets,
    edit,
    random: tape.random,
    ...(taken !== undefined ? { taken } : {}),
  });
  const extendUndo = await deps.commitSheetEdits?.(sheets, planned.stylesheets);
  tape.rewind();
  return {
    extendUndo,
    apply: (live) =>
      live === model
        ? planned
        : applyElementClassEdit({
            model: live,
            stylesheets: sheets,
            edit,
            random: tape.random,
            ...(taken !== undefined ? { taken } : {}),
          }),
  };
}
