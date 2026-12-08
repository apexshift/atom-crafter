import { serializePage } from '../astro/print.ts';
import { parseMarkdownPage, serializeMarkdownPage } from '../markdown/parse.ts';
import { ok, type Result } from '../../shared/result.ts';
import { applyIntent, type Intent } from './intent.ts';
import { plan, type PlanError } from './planner.ts';
import { applySplices } from './splice.ts';

export const isMarkdownPage = (p: string): boolean => /\.mdx?$/i.test(p);
export const isMdx = (p: string): boolean => /\.mdx$/i.test(p);

export function editPage(pagePath: string, disk: string, intents: readonly Intent[]): Result<string, PlanError> {
  if (!isMarkdownPage(pagePath)) {
    const planned = plan(disk, intents);
    if (planned.ok) return ok(applySplices(disk, planned.value));
    const page = intents.filter((i) => i.kind === 'set-page').pop();
    if (planned.error.code !== 'not-editable' || page === undefined) return planned;
    return ok(serializePage(page.model));
  }
  let model = parseMarkdownPage(disk, { mdx: isMdx(pagePath) }).model;
  for (const intent of intents) {
    const applied = applyIntent(model, intent);
    if (!applied.ok) return applied;
    model = applied.value;
  }
  return ok(serializeMarkdownPage(model));
}
