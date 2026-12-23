import { nextFrame } from '../../framework/index.ts';
import { usePageStore } from '../../client/page/usePageStore.ts';
import type { StructureInsertLock } from '../../client/workspace/useWorkspaceStore.ts';
import {
  insertStructureDiv,
  planStructureInsert,
  structureInsertItem,
  type StructureInsertAnchor,
  type StructureInsertWhere,
} from '../../../engine/page/structureInsert.ts';
import type { MoveTarget, Node, PageModel } from '../../../engine/page/pageModel.ts';
import type { InsertSearchItem } from '../../primitives/ui/InsertSearch.tsx';
import type { MutationResult } from '../../features/pages/usePageModel.ts';

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const LOREM =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Suspendisse varius ' +
  'enim in eros elementum tristique. Duis cursus, mi quis viverra ornare, eros ' +
  'dolor interdum nulla, ut commodo diam libero vitae erat. Aenean faucibus nibh ' +
  'et justo cursus id rutrum lorem imperdiet. Nunc ut sem vitae risus tristique ' +
  'posuere.';

const DEFAULT_TEXT: Record<string, string> = {
  h1: 'Heading',
  h2: 'Heading',
  h3: 'Heading',
  h4: 'Heading',
  h5: 'Heading',
  h6: 'Heading',
  p: LOREM,
};

export function nodeForInsertItem(item: InsertSearchItem, id: string, nextId: () => string): Node | null {
  if (item.type === 'element') {
    const tag = typeof item.tag === 'string' ? item.tag : 'div';
    const placeholder = DEFAULT_TEXT[tag];
    return {
      id,
      kind: 'element',
      name: tag,
      props: {},
      children: VOID_ELEMENTS.has(tag)
        ? null
        : placeholder
          ? [{ id: nextId(), kind: 'text', value: placeholder }]
          : [],
    };
  }
  if (item.type === 'map') return { id, kind: 'map', head: '[].map((item) => (', children: [] };
  if (item.type === 'cond') {
    return {
      id,
      kind: 'cond',
      op: '&&',
      test: 'true',
      children: [{ id: nextId(), kind: 'branch', name: 'then', children: [] }],
    };
  }
  if (item.type === 'comment') return { id, kind: 'comment', value: ' Comment ' };
  if (item.type === 'text') return { id, kind: 'text', value: 'Text' };
  if (item.type === 'expr') return { id, kind: 'expr', value: '{/* code */}' };
  if (item.type === 'doctype') return { id, kind: 'raw-line', value: '<!doctype html>' };
  if (item.type === 'style' || item.type === 'script') {
    return { id, kind: 'raw', name: item.type, props: {}, inner: '' };
  }
  return null;
}

export function focusStructureRow(id: string) {
  nextFrame(() => {
    const row = document.querySelector(`[role="tree"] [data-node-id="${CSS.escape(id)}"]:not([data-pseudo])`);
    if (row instanceof HTMLElement) row.focus();
  });
}

export function lockedInsertTarget(
  model: PageModel,
  lock: StructureInsertLock,
  item: InsertSearchItem,
): MoveTarget | null {
  const plan = planStructureInsert(
    model,
    lock.anchor,
    lock.where,
    structureInsertItem(item),
    usePageStore.getState().getInsertables(),
  );
  return plan.ok ? plan.target : null;
}

export function mutateStructureDiv(
  model: PageModel,
  anchor: StructureInsertAnchor,
  where: StructureInsertWhere,
  id: string,
): MutationResult & { inserted: string | null } {
  const result = insertStructureDiv({
    model,
    stylesheets: [],
    anchor,
    where,
    insertables: usePageStore.getState().getInsertables(),
    id,
    taken: new Set(usePageStore.getState().projectClasses),
  });
  if (!result.ok) return { model, inserted: null };
  const inserted = result.mutation.nodeId ?? id;
  return { model: result.mutation.model, suggestedNextId: inserted, inserted };
}
