// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Root } from 'postcss';
import { afterEach, describe, expect, test } from 'vitest';
import { scaffoldProject } from '../../electron-main/project/scaffold.ts';
import { isLayered, readContainer } from '../../electron-renderer/features/style-panel/lib/css-layers.ts';
import { CSS_LAYERS } from '../../shared/cssLayers.ts';
import { globalStyle, layerBlock } from '../helpers/layoutStyle.ts';

describe('an empty Astro project starts with cascade layers', () => {
  let dir: string;

  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function scaffold(): Root {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-scaffold-layers-'));
    scaffoldProject(dir, 'my-site');
    return globalStyle(fs.readFileSync(path.join(dir, 'src/layouts/BaseLayout.astro'), 'utf8'));
  }

  test('the layout style block opens with the order line', () => {
    const style = scaffold();
    expect(style.first).toMatchObject({ type: 'atrule', name: 'layer', params: CSS_LAYERS.join(', ') });
    expect(isLayered(style)).toBe(true);
  });

  test('project meta records the starter and cssLayers 1', () => {
    scaffold();
    const meta = JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter/project.json'), 'utf8'));
    expect(meta).toEqual({ version: 1, starter: 'empty-astro', designSystem: false, cssLayers: 1 });
  });

  test('ac.reset holds only the [hidden] rule', () => {
    const reset = layerBlock(scaffold(), 'ac.reset');
    expect(reset?.nodes).toHaveLength(1);
    expect(reset?.first).toMatchObject({ type: 'rule', selector: '[hidden]' });
    expect(reset?.first?.toString()).toBe('[hidden] { display: none !important; }');
  });

  test('the starter rules live in ac.shared, where the Style panel reads them', () => {
    const style = scaffold();
    expect(style.nodes.filter((node) => node.type === 'rule')).toEqual([]);
    const selectors: string[] = [];
    readContainer(style)?.each((node) => {
      if (node.type === 'rule') selectors.push(node.selector);
    });
    expect(selectors).toEqual(['*', 'body']);
    expect(readContainer(style)).toBe(layerBlock(style, 'ac.shared'));
  });
});
