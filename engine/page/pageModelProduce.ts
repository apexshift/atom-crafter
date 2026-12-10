// Shared Mutative producer for page-model trees.
// DEV: auto-freeze + strict so accidental in-place writes throw.
// Production: freeze/strict off so large trees skip Proxy/freeze cost.

import { makeCreator, type Draft } from 'mutative';
import type { PageModel } from '../../shared/domain/pageModel.ts';

function devBuild(): boolean {
  if (!('env' in import.meta)) return false;
  const env = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env;
  return env?.DEV === true;
}

const isDev = devBuild();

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
