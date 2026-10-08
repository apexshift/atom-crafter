// Shared Mutative producer for page-model trees.
// DEV: auto-freeze + strict so accidental in-place writes throw.
// Production: freeze/strict off so large trees skip Proxy/freeze cost.

import { makeCreator, type Draft } from 'mutative';
import type { PageModel } from './pageModel';

const isDev = import.meta.env.DEV;

const create = makeCreator({
  enableAutoFreeze: isDev,
  strict: isDev,
});

export function producePageModel(
  model: PageModel,
  recipe: (draft: Draft<PageModel>) => void
): PageModel {
  // Keep PageModel (soft read-only); DEV freeze enforces at runtime.
  // eslint-disable-next-line local/no-unvalidated-assertion
  return create(model, recipe) as PageModel;
}
