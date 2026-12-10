// @vitest-environment node
// CMS panel grouping and WordPress rows (#740 split out of CmsPanel).

import { describe, test, expect } from 'vitest';
import type { WpSourceEntry } from '../../electron-renderer/platform/ipc';
import type { CmsCollection } from '../../electron-renderer/features/cms/cmsSchema.js';
import { buildGroups, buildWpRows, groupOf } from '../../electron-renderer/features/cms/cmsPanelModel.ts';

const coll = (rel: string, dir: string): CmsCollection => ({
  rel,
  name: rel,
  dir,
  label: rel,
  error: null,
  items: [],
  single: false,
  rootKey: null,
});

const source = (over: Partial<WpSourceEntry> = {}): WpSourceEntry => ({
  id: 's1',
  type: 'wordpress',
  url: 'https://example.test',
  contentTypes: [{ restBase: 'self-storage', label: 'Self Storage' }],
  ...over,
});

describe('groupOf', () => {
  test('an exported const groups by its source file', () => {
    expect(groupOf({ rel: 'data/team.ts#team', dir: 'data/team.ts' })).toEqual({
      key: 'data/team.ts',
      kind: 'file',
      label: 'Team.ts',
      path: 'src/data/team.ts',
    });
  });

  test('a JSON file groups by its folder; the root folder is src', () => {
    expect(groupOf({ rel: 'data/a.json', dir: 'data' }).label).toBe('data');
    expect(groupOf({ rel: 'a.json', dir: '' })).toMatchObject({ label: 'src', path: 'src' });
  });
});

describe('buildGroups', () => {
  test('collections in one folder share a group', () => {
    const groups = buildGroups([coll('data/a.json', 'data'), coll('data/b.json', 'data')], null);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((c) => c.rel)).toEqual(['data/a.json', 'data/b.json']);
  });

  test('only the .astro file being edited is listed, first, badged as this page', () => {
    const groups = buildGroups(
      [
        coll('data/a.json', 'data'),
        coll('pages/index.astro#x', 'pages/index.astro'),
        coll('pages/about.astro#x', 'pages/about.astro'),
      ],
      'pages/index.astro',
    );
    expect(groups.map((g) => [g.key, g.badge])).toEqual([
      ['pages/index.astro', 'this page'],
      ['data', null],
    ]);
  });
});

describe('buildWpRows', () => {
  test('registered collections take their label from sources.json', () => {
    const rows = buildWpRows(
      [{ name: 'selfStorageLoader', sourceType: 'wordpress', sourceId: 's1', restBase: 'self-storage' }],
      [source()],
    );
    expect(rows).toEqual([
      {
        key: 'selfStorageLoader',
        label: 'Self Storage',
        collectionName: 'selfStorageLoader',
        navigable: true,
        sourceId: 's1',
        restBase: 'self-storage',
      },
    ]);
  });

  test('before registration, rows come from enabled sources with the loader name', () => {
    const rows = buildWpRows([], [source(), source({ id: 's2', enabled: false })]);
    expect(rows).toEqual([
      {
        key: 's1:self-storage',
        label: 'Self Storage',
        collectionName: 'selfStorageLoader',
        navigable: true,
        sourceId: 's1',
        restBase: 'self-storage',
      },
    ]);
  });
});
