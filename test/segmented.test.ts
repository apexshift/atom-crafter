// Segmented bar invariant checks.
// Batch A (issue #350) migrated DisplayControl, DirectionControl, PositionSection,
// and FlexChildSection off SegmentPill onto SegmentedControl.
// Batch B (issue #351) completed the migration: SizeSection, TypographySection,
// BordersSection, and EffectsSection are now all on SegmentedControl.
// SegmentPill and SegmentedField have been deleted.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

describe('segmented — display bar, sliding pill', () => {
  describe('source checks', () => {
    test('all migrated files use no SegmentPill or embed-editor_display-seg classes', () => {
      const panel = path.join(ROOT, 'src', 'style-panel');
      const migrated = [
        'DisplayControl.tsx',
        'DirectionControl.tsx',
        'PositionSection.tsx',
        'FlexChildSection.tsx',
        'SizeSection.tsx',
        'TypographySection.tsx',
        'BordersSection.tsx',
        'EffectsSection.tsx',
      ];
      for (const file of migrated) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        expect(source.includes('<SegmentPill'), [`${file} still renders a SegmentPill`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-seg'), [`${file} still uses embed-editor_display-seg`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-arrow'), [`${file} still uses embed-editor_display-arrow`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-menu'), [`${file} still uses embed-editor_display-menu`].join('\n    ')).toBe(false);
      }
    });

    test('no style-panel file renders embed-editor_display-seg', () => {
      const panel = path.join(ROOT, 'src', 'style-panel');
      const users = fs
        .readdirSync(panel)
        .filter((f) => f.endsWith('.tsx'))
        .filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-seg'));
      expect(users, ['files still using embed-editor_display-seg', users.join(', ')].filter((x) => x !== '').join('\n    ')).toEqual([]);
    });
  });

  describe('CSS checks', () => {
    test('pill carries background and moves', () => {
      const css = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'embed-editor.css'), 'utf8');
      const rule = (selector: string) => {
        const out: string[] = [];
        let from = 0;
        for (;;) {
          const at = css.indexOf(selector + ' {', from);
          if (at < 0) break;
          const end = css.indexOf('}', at);
          out.push(css.slice(at, end));
          from = end + 1;
        }
        return out.length ? out.join('\n') : null;
      };
      expect(/background:\s*var\(--surface-control\)/.test(rule('.embed-editor_display-indicator') || ''), 'the pill is the thing that carries the background').toBe(true);
      expect(/transition:\s*transform/.test(rule('.embed-editor_display-indicator.is-animated') || ''), 'and the thing that moves').toBe(true);
      expect(!/background/.test(rule('.embed-editor_display-seg.is-selected') || '') && !css.includes('.embed-editor_display-seg.is-selected:hover'), ['a selected segment has no background of its own', rule('.embed-editor_display-seg.is-selected') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/background:\s*none/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || '') && /color:\s*var\(--color-text-primary\)/.test(rule('.embed-editor_display-seg:hover:not(:disabled)') || ''), ['hover moves the label, not a background', rule('.embed-editor_display-seg:hover:not(:disabled)') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/background:\s*none/.test(rule('.embed-editor_display-arrow:hover:not(:disabled)') || ''), ['the chevron beside them agrees', rule('.embed-editor_display-arrow:hover:not(:disabled)') || 'no rule'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/z-index:\s*1/.test(rule('.embed-editor_display-seg') || ''), 'and the segments sit above the pill rather than under it').toBe(true);
    });
  });
});
