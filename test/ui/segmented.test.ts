// Segmented bar invariant checks.
// Batch A (issue #350) migrated DisplayControl, DirectionControl, PositionSection,
// and FlexChildSection off SegmentPill onto SegmentedControl.
// Batch B (issue #351) completed the migration: SizeSection, TypographySection,
// BordersSection, and EffectsSection are now all on SegmentedControl.
// Contract (issue #352) cleaned up GridControls, removed SegmentPill, SegmentedField,
// the embed-editor_display-* CSS family, u-field CSS, and embed-editor_seg-text.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..', '..');

describe('segmented — display bar, sliding pill', () => {
  describe('source checks', () => {
    test('all migrated files use no SegmentPill or embed-editor_display-* classes', () => {
      const panel = path.join(ROOT, 'electron-renderer', 'features', 'style-panel');
      const migrated = [
        'DisplayControl.tsx',
        'DirectionControl.tsx',
        'PositionSection.tsx',
        'FlexChildSection.tsx',
        'SizeSection.tsx',
        'TypographySection.tsx',
        'BordersSection.tsx',
        'EffectsSection.tsx',
        'GridControls.tsx',
      ];
      for (const file of migrated) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        expect(source.includes('<SegmentPill'), [`${file} still renders a SegmentPill`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-seg'), [`${file} still uses embed-editor_display-seg`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-arrow'), [`${file} still uses embed-editor_display-arrow`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-menu'), [`${file} still uses embed-editor_display-menu`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-input'), [`${file} still uses embed-editor_display-input`].join('\n    ')).toBe(false);
      }
    });

    test('no style-panel file renders embed-editor_display-seg or embed-editor_display-arrow', () => {
      const panel = path.join(ROOT, 'electron-renderer', 'features', 'style-panel');
      const files = fs.readdirSync(panel).filter((f) => f.endsWith('.tsx'));
      const segUsers = files.filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-seg'));
      const arrowUsers = files.filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-arrow'));
      expect(segUsers, ['files still using embed-editor_display-seg', segUsers.join(', ')].filter((x) => x !== '').join('\n    ')).toEqual([]);
      expect(arrowUsers, ['files still using embed-editor_display-arrow', arrowUsers.join(', ')].filter((x) => x !== '').join('\n    ')).toEqual([]);
    });

    // #750: one SegmentedControl, in generic UI (style panel and IDE both use it).
    test('SegmentedControl lives only in electron-renderer/primitives/ui and nothing imports the old style-panel path', () => {
      expect(fs.existsSync(path.join(ROOT, 'electron-renderer', 'primitives', 'ui', 'SegmentedControl.tsx'))).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'components', 'SegmentedControl.tsx'))).toBe(false);
      const walk = (dir: string): string[] =>
        fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(ts|tsx|js|jsx)$/.test(e.name) ? [path.join(dir, e.name)] : []);
      const stale = walk(path.join(ROOT, 'electron-renderer')).filter((f) =>
        /from\s+['"][^'"]*components\/SegmentedControl(\.[jt]sx?)?['"]/.test(fs.readFileSync(f, 'utf8')));
      expect(stale.map((f) => path.relative(ROOT, f))).toEqual([]);
    });

  });

  describe('CSS checks', () => {
    test('the embed-editor_display-* CSS family has been deleted', () => {
      const css = fs.readFileSync(path.join(ROOT, 'electron-renderer', 'features', 'style-panel', 'embed-editor.css'), 'utf8');
      expect(css.includes('.embed-editor_display-indicator'), 'embed-editor_display-indicator still present').toBe(false);
      expect(css.includes('.embed-editor_display-seg'), 'embed-editor_display-seg still present').toBe(false);
      expect(css.includes('.embed-editor_display-arrow'), 'embed-editor_display-arrow still present').toBe(false);
      expect(css.includes('.embed-editor_display-input'), 'embed-editor_display-input still present').toBe(false);
      expect(css.includes('.embed-editor_display-menu'), 'embed-editor_display-menu still present').toBe(false);
    });
  });
});
