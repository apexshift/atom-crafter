import { applyElementClassEdit, type ElementClassEdit } from '../../../engine/page/elementClassEdit.ts';
import type { PageModel } from '../../../engine/page/pageModel.ts';
import { usePageStore } from '../../client/page/usePageStore.ts';

export function mintedInsert(model: PageModel, edit: ElementClassEdit) {
  return applyElementClassEdit({
    model,
    stylesheets: [],
    edit,
    taken: new Set(usePageStore.getState().projectClasses),
  });
}
