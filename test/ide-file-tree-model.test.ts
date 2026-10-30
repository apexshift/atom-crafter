// @vitest-environment node
// IDE File tree pure helpers (#593): path filtering + width clamp.
// Fake listings only — no IPC, no React.

import { describe, test, expect } from 'vitest';
import {
  shouldHideRelPath,
  filterProjectRels,
  buildIdeFolderNodes,
  clampTreeWidth,
  defaultTreeWidth,
  MIN_TREE_WIDTH,
  MIN_EDITOR_WIDTH,
  DEFAULT_TREE_WIDTH,
} from '../src/ide/fileTreeModel.ts';

describe('File tree path filtering (#593)', () => {
  test('hides node_modules, .git, and nested matches', () => {
    expect(shouldHideRelPath('node_modules/lodash/index.js')).toBe(true);
    expect(shouldHideRelPath('.git/config')).toBe(true);
    expect(shouldHideRelPath('src/vendor/node_modules/x.js')).toBe(true);
    expect(shouldHideRelPath('src/pages/index.astro')).toBe(false);
    expect(shouldHideRelPath('package.json')).toBe(false);
  });

  test('filterProjectRels drops hidden paths and keeps project files', () => {
    const input = [
      'src/pages/index.astro',
      'node_modules/x/index.js',
      '.git/HEAD',
      'src/components/Hero.astro',
      'dist/index.html', // may be gitignored in real listings; keep if present
    ];
    expect(filterProjectRels(input)).toEqual([
      'src/pages/index.astro',
      'src/components/Hero.astro',
      'dist/index.html',
    ]);
  });
});

describe('File tree folder nodes (#593)', () => {
  test('builds nested folders before files, sorted by name', () => {
    const nodes = buildIdeFolderNodes([
      'src/pages/index.astro',
      'src/components/Hero.astro',
      'package.json',
      'src/pages/about.astro',
    ]);

    expect(nodes.map((n) => n.kind + ':' + (n.kind === 'folder' ? n.label : n.label))).toEqual([
      'folder:src',
      'leaf:package.json',
    ]);

    const src = nodes[0];
    expect(src?.kind).toBe('folder');
    if (src?.kind !== 'folder') return;
    expect(src.children.map((c) => c.kind + ':' + c.label)).toEqual([
      'folder:components',
      'folder:pages',
    ]);
  });
});

describe('File tree expand / collapse all', () => {
  const REL = ['src/pages/blog/post.md', 'src/components/Hero.astro', 'docs/a.md'];

  function openFlags(
    nodes: ReturnType<typeof buildIdeFolderNodes>,
    out: Record<string, boolean | undefined> = {},
  ) {
    for (const n of nodes) {
      if (n.kind !== 'folder') continue;
      out[n.path] = n.defaultOpen;
      openFlags(n.children, out);
    }
    return out;
  }

  test('by default only top-level folders start open', () => {
    expect(openFlags(buildIdeFolderNodes(REL))).toEqual({
      docs: true,
      src: true,
      'src/components': false,
      'src/pages': false,
      'src/pages/blog': false,
    });
  });

  test('"all" opens every folder; "none" closes every folder', () => {
    const all = Object.values(openFlags(buildIdeFolderNodes(REL, [], 'all')));
    const none = Object.values(openFlags(buildIdeFolderNodes(REL, [], 'none')));
    expect(all.every((v) => v === true)).toBe(true);
    expect(none.every((v) => v === false)).toBe(true);
    expect(all).toHaveLength(5);
  });
});

describe('File tree width (#593)', () => {
  test('default is ~20% of container, floored by DEFAULT_TREE_WIDTH when larger', () => {
    expect(defaultTreeWidth(2000)).toBe(400); // 20% of 2000
    expect(defaultTreeWidth(1000)).toBe(DEFAULT_TREE_WIDTH); // 20%=200 < 260 → 260
  });

  test('clamp enforces min tree and min editor widths', () => {
    expect(clampTreeWidth(50, 1000)).toBe(MIN_TREE_WIDTH);
    expect(clampTreeWidth(900, 1000)).toBe(1000 - MIN_EDITOR_WIDTH);
    expect(clampTreeWidth(260, 1000)).toBe(260);
  });
});
