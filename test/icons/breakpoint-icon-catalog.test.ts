// The icon catalog the breakpoint manager popover (#211) picks from —
// every id must resolve to a real ui/ icon, and an id a project saved that
// no longer exists must still render something rather than crash a button.

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { BREAKPOINT_ICON_IDS, breakpointIconComponent, breakpointIconComponentFor } from '../../src/icons/breakpointIconCatalog.ts';
import { DesktopIcon } from '../../src/icons/index.ts';

const UI_DIR = path.join(__dirname, '..', '..', 'src', 'icons', 'ui');

describe('breakpoint icon catalog', () => {
  test('every catalog id names a real file in src/icons/ui', () => {
    const missing = BREAKPOINT_ICON_IDS.filter((id) => !fs.existsSync(path.join(UI_DIR, `${id}.svg`)));
    expect(missing).toEqual([]);
  });

  test('the catalog has no duplicate ids', () => {
    expect(new Set(BREAKPOINT_ICON_IDS).size).toBe(BREAKPOINT_ICON_IDS.length);
  });

  test('every catalog id resolves to a component', () => {
    for (const id of BREAKPOINT_ICON_IDS) {
      expect(breakpointIconComponent(id), id).toBeTypeOf('function');
    }
  });

  test('desktop resolves to DesktopIcon', () => {
    expect(breakpointIconComponent('desktop')).toBe(DesktopIcon);
  });

  test('an unknown or missing id falls back to DesktopIcon instead of throwing', () => {
    expect(breakpointIconComponent('not-a-real-icon')).toBe(DesktopIcon);
    expect(breakpointIconComponent(undefined)).toBe(DesktopIcon);
    expect(breakpointIconComponent(null)).toBe(DesktopIcon);
  });

  test('a breakpoint saved with the old page-tree icon id still draws that glyph', () => {
    expect(breakpointIconComponent('navigator')).toBe(breakpointIconComponent('structure'));
  });
});

describe('breakpointIconComponentFor', () => {
  // A project's atomcrafter.breakpoints.json written before this ticket has no
  // `icon` field at all — electron/breakpoints.js only seeds defaults into a
  // *missing* file, it never backfills an existing one. Each default id must
  // still resolve to the icon it always drew, not a blanket fallback.
  test('a default breakpoint with no icon field resolves to its historical icon, not a shared fallback', () => {
    expect(breakpointIconComponentFor({ id: 'tablet' })).toBe(breakpointIconComponent('tablet'));
    expect(breakpointIconComponentFor({ id: 'mobile-landscape' })).toBe(breakpointIconComponent('mobile-landscape'));
    expect(breakpointIconComponentFor({ id: 'mobile-portrait' })).toBe(breakpointIconComponent('phone'));
    expect(breakpointIconComponentFor({ id: 'tablet' })).not.toBe(breakpointIconComponentFor({ id: 'mobile-portrait' }));
  });

  test('an explicit icon field wins over the id-based default', () => {
    expect(breakpointIconComponentFor({ id: 'tablet', icon: 'layout' })).toBe(breakpointIconComponent('layout'));
  });

  test('a custom breakpoint id with no icon falls back to the shared default', () => {
    expect(breakpointIconComponentFor({ id: 'small-phone' })).toBe(DesktopIcon);
  });
});
