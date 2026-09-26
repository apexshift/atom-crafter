import { describe, it, expect } from 'vitest';
import { buildSrcTree, entryByPath } from '../src/catalogue/tree.ts';

describe('catalogue folder tree', () => {
  it('root is the src/ folder with children', () => {
    const tree = buildSrcTree();
    expect(tree.kind).toBe('folder');
    expect(tree.label).toBe('src');
    expect(tree.path).toBe('src');
    expect(tree.children.length).toBeGreaterThan(0);
  });

  it('has at least one folder with hasExamples=true', () => {
    const tree = buildSrcTree();
    const hasAny = tree.children.some(
      (c) => c.kind === 'folder' && c.hasExamples,
    );
    expect(hasAny).toBe(true);
  });

  it('src/ui folder has examples and contains entry nodes', () => {
    const tree = buildSrcTree();
    const ui = tree.children.find((c) => c.kind === 'folder' && c.label === 'ui');
    expect(ui?.kind).toBe('folder');
    if (ui?.kind !== 'folder') return;
    expect(ui.hasExamples).toBe(true);
    const entries = ui.children.filter((c) => c.kind === 'entry');
    expect(entries.length).toBeGreaterThan(0);
  });

  it('does not include consumer-marked files in the rail', () => {
    // Consumer files are in src/ui/ (BranchActions, PanelRail, etc.)
    // None of them have .examples.tsx siblings, so entryByPath should not
    // contain their base paths.
    const paths = [...entryByPath.keys()];
    const consumerNames = ['BranchActions', 'PanelRail', 'FileStatus', 'PageSwitcher', 'DynamicPicker', 'soundScope', 'LinkField', 'WelcomeBackground'];
    for (const name of consumerNames) {
      expect(paths.some((p) => p.endsWith(`/${name}`))).toBe(false);
    }
  });

  it('greyed-out folders have hasExamples=false', () => {
    const tree = buildSrcTree();
    // src/panels should have no examples currently
    const panels = tree.children.find((c) => c.kind === 'folder' && c.label === 'panels');
    if (panels?.kind === 'folder') {
      expect(panels.hasExamples).toBe(false);
    }
  });

  it('entryByPath keys are src/ paths without extension', () => {
    for (const key of entryByPath.keys()) {
      expect(key).toMatch(/^src\//);
      expect(key).not.toMatch(/\.tsx?$/);
    }
  });
});
