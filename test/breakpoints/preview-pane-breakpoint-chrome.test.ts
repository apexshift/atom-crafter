// #812: PreviewPane chrome hooks must use breakpoint vocabulary, not the
// leftover Phase-E "device-*" class names agents still copy-paste.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { walkFiles } from '../walkFiles';

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, 'electron-renderer');

const FORBIDDEN = [
  'device-btns',
  'device-indicator',
  'device-divider',
  'device-manage-btn',
] as const;

describe('PreviewPane breakpoint chrome vocabulary (#812)', () => {
  test('electron-renderer has no leftover device-* chrome class hooks', () => {
    const hits: string[] = [];
    for (const file of walkFiles(SRC, (name) => /\.(tsx?|css)$/.test(name))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const name of FORBIDDEN) {
        if (text.includes(name)) hits.push(`${path.relative(ROOT, file)}: ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test('PreviewPane uses breakpoint-* chrome hooks instead', () => {
    const pane = fs.readFileSync(path.join(SRC, 'app', 'canvas', 'PreviewPane.tsx'), 'utf8');
    const css = fs.readFileSync(path.join(SRC, 'app', 'canvas', 'PreviewPane.css'), 'utf8');
    for (const name of [
      'breakpoint-btns',
      'breakpoint-indicator',
      'breakpoint-divider',
      'breakpoint-manage-btn',
    ] as const) {
      expect(pane, name).toContain(name);
      expect(css, name).toContain(`.${name}`);
    }
  });
});
