// Segmented bar invariant checks.
// Batch A (issue #350) migrated DisplayControl, DirectionControl, PositionSection,
// and FlexChildSection off SegmentPill onto SegmentedControl. The source checks
// below verify the four migrated files are clean AND that the remaining bars
// (SizeSection, TypographySection, BordersSection, SegmentedField) still use the
// shared SegmentPill pattern correctly.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

describe('segmented — display bar, sliding pill', () => {
  describe('source checks', () => {
    test('migrated files use no SegmentPill or embed-editor_display classes', () => {
      const panel = path.join(ROOT, 'src', 'style-panel');
      const migrated = [
        'DisplayControl.tsx',
        'DirectionControl.tsx',
        'PositionSection.tsx',
        'FlexChildSection.tsx',
      ];
      for (const file of migrated) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        expect(source.includes('<SegmentPill'), [`${file} still renders a SegmentPill`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-seg'), [`${file} still uses embed-editor_display-seg`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-arrow'), [`${file} still uses embed-editor_display-arrow`].join('\n    ')).toBe(false);
        expect(source.includes('embed-editor_display-menu'), [`${file} still uses embed-editor_display-menu`].join('\n    ')).toBe(false);
      }
    });

    test('every non-migrated bar draws a pill in each of its tracks', () => {
      // These files still use the shared SegmentPill pattern (batch B/C).
      const panel = path.join(ROOT, 'src', 'style-panel');
      const bars = [
        'SizeSection.tsx',
        'TypographySection.tsx',
        'BordersSection.tsx',
        'SegmentedField.tsx',
      ];
      for (const file of bars) {
        const source = fs.readFileSync(path.join(panel, file), 'utf8');
        const tracks = (source.match(/className=\{`embed-editor_display /g) || []).length;
        const pills = (source.match(/<SegmentPill \/>/g) || []).length;
        expect(tracks > 0 && pills === tracks, [`${file.replace('.tsx', '')} draws a pill in each of its tracks`, `${pills} pills for ${tracks} tracks`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      }

      // No file outside the known bars should render embed-editor_display-seg.
      const users = fs
        .readdirSync(panel)
        .filter((f) => f.endsWith('.tsx'))
        .filter((f) => fs.readFileSync(path.join(panel, f), 'utf8').includes('embed-editor_display-seg'));
      expect(users.every((f) => bars.includes(f)), ['and no other file renders segments without one', users.filter((f) => !bars.includes(f)).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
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
