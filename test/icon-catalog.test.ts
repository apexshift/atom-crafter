// @vitest-environment node
// Catalog contract (#187 / #186). Two real-tree scans, not fixtures:
// completeness walks src/icons like the declaration sweep walks src/ and
// electron/; single-source walks the renderer with a documented allowlist
// in the same shape as the accelerator-drift markup scan. They do not
// snapshot filenames, path data, or SVGO output.
//
// Completeness is the one with teeth for this ticket — a seed file with
// no barrel export is red. Importing that file from outside the barrel
// does not satisfy it. Single-source is green with a still-broad
// allowlist; later tickets shrink that list, they do not add a second scan.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

const REPO = path.join(__dirname, '..');
const ICONS = path.join(REPO, 'src', 'icons');
const BARREL = path.join(ICONS, 'index.ts');
const SRC = path.join(REPO, 'src');

const SOURCE = /\.(js|jsx|ts|tsx)$/;

function walk(dir: string, matches: (name: string) => boolean, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, matches, found);
    else if (matches(entry.name)) found.push(full);
  }
  return found;
}

function posixFrom(root: string, full: string): string {
  return path.relative(root, full).split(path.sep).join('/');
}

/** `ui/plus.svg` → `PlusIcon`. Folder is not part of the export name. */
function exportName(rel: string): string {
  const base = path.basename(rel, '.svg');
  return base.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('') + 'Icon';
}

function authoredSvgs(): string[] {
  return walk(ICONS, (name) => name.endsWith('.svg'))
    .map((full) => posixFrom(ICONS, full))
    .sort();
}

/**
 * Renderer files that still contain authored inline `<svg>`. Broad on
 * purpose for #187 — later tickets shrink this to the runtime cases
 * (easing-curve bezier, user clip-path markup). Adding a `.svg` file is
 * never a failure of the single-source scan.
 */
const INLINE_SVG_ALLOWLIST: readonly string[] = [
  'src/style-panel/AlignControl.tsx',
  'src/style-panel/BackgroundSection.tsx',
  'src/style-panel/BordersSection.tsx',
  'src/style-panel/clip-path/ClipPath.tsx',
  'src/style-panel/components/ColorPicker.tsx',
  'src/style-panel/components/FieldLabel.tsx',
  'src/style-panel/components/HelpPopover.tsx',
  'src/style-panel/components/IconButton.tsx',
  'src/style-panel/components/Select.tsx',
  'src/style-panel/cursor-icons.tsx',
  'src/style-panel/DirectionControl.tsx',
  'src/style-panel/DisplayControl.tsx',
  'src/style-panel/EasingEditor.tsx',
  'src/style-panel/EffectsSection.tsx',
  'src/style-panel/EmbedEditor.tsx',
  'src/style-panel/FlexChildSection.tsx',
  'src/style-panel/GapControl.tsx',
  'src/style-panel/GradientEditor.tsx',
  'src/style-panel/GridControls.tsx',
  'src/style-panel/GridSettings.tsx',
  'src/style-panel/LayerList.tsx',
  'src/style-panel/LayoutSection.tsx',
  'src/style-panel/PositionSection.tsx',
  'src/style-panel/ProvenanceList.tsx',
  'src/style-panel/SegmentedField.tsx',
  'src/style-panel/SizeSection.tsx',
  'src/style-panel/SpacingBox.tsx',
  'src/style-panel/SpacingSection.tsx',
  'src/style-panel/transform-icons.tsx',
  'src/style-panel/TransformSettings.tsx',
  'src/style-panel/TypographySection.tsx',
  'src/style-panel/VariableConnect.tsx',
  'src/ui/FluidBadge.jsx',
  'src/ui/SectionBlock.tsx',
  'src/ui/StackiLogo.jsx',
  'src/ui/VariableTypeIcon.jsx',
];

const ALLOWLIST = new Set(INLINE_SVG_ALLOWLIST);

function rendererSource(): string[] {
  return walk(SRC, (name) => SOURCE.test(name))
    .map((full) => posixFrom(REPO, full))
    .sort();
}

describe('catalog completeness', () => {
  test('the walk reaches a nested seed file', () => {
    expect(authoredSvgs()).toContain('ui/plus.svg');
    expect(authoredSvgs()).toContain('elements/div.svg');
  });

  test('every authored SVG file is exported from the barrel', () => {
    const barrel = fs.readFileSync(BARREL, 'utf8');
    const missing: string[] = [];

    for (const rel of authoredSvgs()) {
      const name = exportName(rel);
      const imported = new RegExp(`from ['"]\\./${rel}(?:\\?react)?['"]`).test(barrel);
      const exported =
        new RegExp(`export\\s+(?:const|function)\\s+${name}\\b`).test(barrel) ||
        new RegExp(`export\\s*\\{[^}]*\\b${name}\\b`).test(barrel);
      if (!imported || !exported) missing.push(`${rel} → ${name}`);
    }

    expect(missing).toEqual([]);
  });
});

describe('single source', () => {
  test('the sweep reaches the renderer tree', () => {
    const files = rendererSource();
    expect(files).toContain('src/ui/StackiLogo.jsx');
    expect(files).toContain('src/style-panel/components/ColorPicker.tsx');
    expect(files.length).toBeGreaterThan(100);
  });

  test('every allowlisted file still exists and still has an inline svg', () => {
    const stale: string[] = [];
    for (const rel of INLINE_SVG_ALLOWLIST) {
      const full = path.join(REPO, rel);
      if (!fs.existsSync(full) || !fs.readFileSync(full, 'utf8').includes('<svg')) {
        stale.push(rel);
      }
    }
    expect(stale).toEqual([]);
  });

  test('the renderer contains no authored inline SVG outside the allowlist', () => {
    const unexpected: string[] = [];
    for (const rel of rendererSource()) {
      if (!fs.readFileSync(path.join(REPO, rel), 'utf8').includes('<svg')) continue;
      if (!ALLOWLIST.has(rel)) unexpected.push(rel);
    }
    expect(unexpected).toEqual([]);
  });
});
