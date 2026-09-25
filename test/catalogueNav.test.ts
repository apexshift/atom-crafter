import { describe, it, expect } from 'vitest';
import { matches, groupByCategory } from '../src/catalogue/Catalogue.tsx';
import type { CatalogueEntry } from '../src/catalogue/types.ts';

const e = (name: string, category: string | undefined, label = 'x'): CatalogueEntry => ({
  name,
  category,
  description: `About ${name}`,
  examples: [{ label, render: () => null }],
});

describe('catalogue navigation', () => {
  it('filters on name, description, category and example label, ignoring case', () => {
    const entry = e('Dropdown', 'Popups', 'Searchable');
    for (const q of ['drop', 'ABOUT', 'popup', 'searchable', '  ']) expect(matches(entry, q)).toBe(true);
    expect(matches(entry, 'zzz')).toBe(false);
  });

  it('groups by category, sorted, with a fallback group', () => {
    const groups = groupByCategory([e('B', 'Editors'), e('A', 'Popups'), e('C', undefined), e('D', 'Editors')]);
    expect(groups.map(([c, l]) => [c, l.map((x) => x.name)])).toEqual([
      ['Editors', ['B', 'D']],
      ['Other', ['C']],
      ['Popups', ['A']],
    ]);
  });
});
