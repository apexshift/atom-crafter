import type { StructureRowKind } from './rowFace.ts';
import type { StyleStripeKind } from './rowStripe.ts';

export type SearchableRow = {
  key: string;
  nodeId: string;
  parentKey: string | null;
  kind: StructureRowKind;
  label: string;
  chip: { title: string } | null;
  labelled: boolean;
  siteHidden: boolean;
  canvasHidden: boolean;
  cssHidden: boolean;
  stripe: { kind: StyleStripeKind };
  hasKids: boolean;
  searchHit: StructureSearchHit;
  collapsed: boolean;
};

export type StructureFilter =
  | 'all'
  | 'elements'
  | 'components'
  | 'text'
  | 'hidden'
  | 'labelled'
  | 'styled'
  | 'styled-element'
  | 'styled-shared'
  | 'styled-inline';

export type StructureSearchHit = 'match' | 'dim' | null;

export type StructureFilterRow = {
  id: StructureFilter;
  label: string;
  indent: boolean;
  divideBefore: boolean;
};

export const STRUCTURE_FILTER_ROWS: readonly StructureFilterRow[] = [
  { id: 'all', label: 'All', indent: false, divideBefore: false },
  { id: 'elements', label: 'Elements', indent: false, divideBefore: true },
  { id: 'components', label: 'Components', indent: false, divideBefore: false },
  { id: 'text', label: 'Text', indent: false, divideBefore: false },
  { id: 'hidden', label: 'Hidden', indent: false, divideBefore: true },
  { id: 'labelled', label: 'Labelled', indent: false, divideBefore: false },
  { id: 'styled', label: 'Styled', indent: false, divideBefore: true },
  { id: 'styled-element', label: 'Element class', indent: true, divideBefore: false },
  { id: 'styled-shared', label: 'Shared class', indent: true, divideBefore: false },
  { id: 'styled-inline', label: 'Inline style', indent: true, divideBefore: false },
];

export function structureSearchActive(query: string, filter: StructureFilter): boolean {
  return query.trim() !== '' || filter !== 'all';
}

export function rowHaystack(row: SearchableRow, classNames: readonly string[]): string {
  return [row.label, row.chip?.title ?? '', ...classNames].join(' ').toLowerCase();
}

export function applyStructureSearch<T extends SearchableRow>(
  rows: T[],
  query: string,
  filter: StructureFilter,
  classNamesByNode: ReadonlyMap<string, readonly string[]>,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!structureSearchActive(query, filter)) return rows;

  const matches = new Set<string>();
  for (const row of rows) {
    if (!rowPassesFilter(row, filter)) continue;
    const names = classNamesFor(row, classNamesByNode);
    if (needle && !rowHaystack(row, names).includes(needle)) continue;
    matches.add(row.key);
  }

  const byKey = new Map(rows.map((row) => [row.key, row]));
  const keep = new Set<string>();
  const dim = new Set<string>();
  for (const key of matches) {
    keep.add(key);
    let parentKey = byKey.get(key)?.parentKey ?? null;
    while (parentKey) {
      keep.add(parentKey);
      if (!matches.has(parentKey)) dim.add(parentKey);
      parentKey = byKey.get(parentKey)?.parentKey ?? null;
    }
  }

  const keptChild = new Set<string>();
  for (const row of rows) {
    if (keep.has(row.key) && row.parentKey && keep.has(row.parentKey)) {
      keptChild.add(row.parentKey);
    }
  }

  return rows
    .filter((row) => keep.has(row.key))
    .map((row) => ({
      ...row,
      searchHit: matches.has(row.key) ? 'match' : dim.has(row.key) ? 'dim' : null,
      collapsed: row.hasKids && !keptChild.has(row.key),
    }));
}

function classNamesFor(
  row: SearchableRow,
  classNamesByNode: ReadonlyMap<string, readonly string[]>,
): readonly string[] {
  if (row.kind !== 'element' && row.kind !== 'component') return [];
  return classNamesByNode.get(row.nodeId) ?? [];
}

function rowPassesFilter(row: SearchableRow, filter: StructureFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'elements':
      return kindIs(row.kind, 'element');
    case 'components':
      return kindIs(row.kind, 'component');
    case 'text':
      return kindIs(row.kind, 'text');
    case 'hidden':
      return row.siteHidden || row.canvasHidden;
    case 'labelled':
      return row.labelled;
    case 'styled':
      return styled(row.stripe.kind, 'any');
    case 'styled-element':
      return styled(row.stripe.kind, 'element');
    case 'styled-shared':
      return styled(row.stripe.kind, 'shared');
    case 'styled-inline':
      return styled(row.stripe.kind, 'inline');
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}

function kindIs(kind: StructureRowKind, want: StructureRowKind): boolean {
  return kind === want;
}

function styled(kind: StyleStripeKind, want: 'any' | 'element' | 'shared' | 'inline'): boolean {
  switch (want) {
    case 'any':
      return kind !== 'none';
    case 'element':
      return kind === 'element' || kind === 'both';
    case 'shared':
      return kind === 'shared' || kind === 'both';
    case 'inline':
      return kind === 'inline';
    default: {
      const _exhaustive: never = want;
      return _exhaustive;
    }
  }
}
