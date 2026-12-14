// @vitest-environment node
// Atom Design System starter: project meta, the Atom preset, generated CSS,
// and a layout import. Entitlement is that meta, and a plain scaffold has none.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { ATOM_FRAMEWORK_PRESET } from '../../electron-renderer/primitives/tokens/framework-engine.ts';
import { atomDesignSystemBundle } from '../../electron-renderer/app/welcome/atomDesignSystemBundle.ts';
import {
  readDesignSystemEntitled,
  writeAtomDesignSystemProject,
} from '../../electron-main/design-system/designSystemProject.ts';
import { scaffoldProject } from '../../electron-main/project/scaffold.ts';
import { designSystemEntitled } from '../../shared/designSystemEntitlement.ts';
import { isLayered } from '../../electron-renderer/features/style-panel/lib/css-layers.ts';
import { globalStyle } from '../helpers/layoutStyle.ts';

describe('Atom Design System starter files', () => {
  let root: string;

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  function parent(): string {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-ds-starter-'));
    return root;
  }

  test('the starter writes entitlement, the Atom preset, CSS, and a layout import', () => {
    const dir = path.join(parent(), 'my-site');
    const bundle = atomDesignSystemBundle();
    writeAtomDesignSystemProject(dir, 'my-site', bundle);

    const meta = JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter/project.json'), 'utf8'));
    expect(meta).toEqual({ version: 1, starter: 'atom-design-system', designSystem: true, cssLayers: 1 });
    expect(designSystemEntitled(meta)).toBe(true);
    expect(readDesignSystemEntitled(dir)).toBe(true);

    const settings = JSON.parse(fs.readFileSync(path.join(dir, '.atomcrafter/design-system.json'), 'utf8'));
    expect(settings).toEqual(ATOM_FRAMEWORK_PRESET);
    expect(bundle.settings).toEqual(ATOM_FRAMEWORK_PRESET);

    const css = fs.readFileSync(path.join(dir, 'src/styles/design-system.css'), 'utf8');
    expect(css).toBe(bundle.css);
    expect(css).toContain('--primary');

    const layout = fs.readFileSync(path.join(dir, 'src/layouts/BaseLayout.astro'), 'utf8');
    const style = globalStyle(layout);
    expect(isLayered(style)).toBe(true);
    expect(style.nodes[1]).toMatchObject({
      type: 'atrule',
      name: 'import',
      params: "'../styles/design-system.css' layer(ac.framework)",
    });

    const config = fs.readFileSync(path.join(dir, 'astro.config.mjs'), 'utf8');
    expect(config).toContain('find: /^@\\//');
    const tsconfig = JSON.parse(fs.readFileSync(path.join(dir, 'tsconfig.json'), 'utf8'));
    expect(tsconfig.compilerOptions.paths['@/*']).toEqual(['./src/*']);
  }, 30000);

  test('a plain scaffold does not grant entitlement', () => {
    const dir = path.join(parent(), 'plain');
    scaffoldProject(dir, 'plain');
    expect(readDesignSystemEntitled(dir)).toBe(false);
    expect(designSystemEntitled(null)).toBe(false);
    expect(designSystemEntitled({ version: 1, starter: 'atom-design-system' })).toBe(false);
    expect(designSystemEntitled({ version: 1, designSystem: false })).toBe(false);
    expect(designSystemEntitled({ designSystem: true })).toBe(false);
  }, 30000);

  test('rewriting tokens leaves the entitlement file alone', () => {
    const dir = path.join(parent(), 'my-site');
    writeAtomDesignSystemProject(dir, 'my-site', atomDesignSystemBundle());
    const metaPath = path.join(dir, '.atomcrafter/project.json');
    const before = fs.readFileSync(metaPath, 'utf8');

    fs.writeFileSync(
      path.join(dir, '.atomcrafter/design-system.json'),
      JSON.stringify({ colors: [{ slug: 'primary', value: '#000000' }] }, null, 2),
    );
    fs.rmSync(path.join(dir, 'src/styles/design-system.css'));

    expect(fs.readFileSync(metaPath, 'utf8')).toBe(before);
    expect(readDesignSystemEntitled(dir)).toBe(true);
  }, 30000);
});
