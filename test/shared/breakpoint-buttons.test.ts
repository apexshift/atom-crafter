// The canvas breakpoint buttons (#162, rewritten for #210).
//
// Buttons are now generated from the project's own breakpoint list
// (atomcrafter.breakpoints.json, read into the `breakpoints` prop) rather than a
// hardcoded BREAKPOINT_BUTTONS array — breakpointButtonsFor() maps each breakpoint id to a
// registry command id and icon, so a button and the style panel's
// equivalently-named breakpoint always resolve to the same width. These
// tests are intentionally static — they read the source rather than mounting
// the component, because what they verify is authorship (the right data is
// written in the right place) rather than browser behaviour.

import { describe, test, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BY_ID } from '../../shared/shortcuts/registry.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREVIEW_PANE = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'panels', 'PreviewPane.tsx'),
  'utf8'
);

const BREAKPOINT_COMMAND_IDS = [
  'showDesktopBreakpoint',
  'showTabletBreakpoint',
  'showMobileLandscapeBreakpoint',
  'showMobilePortraitBreakpoint',
  'showAllBreakpoints',
] as const;

describe('breakpoint buttons — generated from the shared breakpoint list', () => {
  test('there is no hardcoded BREAKPOINT_BUTTONS array of breakpoint widths', () => {
    // The old format: a literal array of { key, commandId, Icon, width, from }
    // entries. Buttons now come from mapping over the `breakpoints` prop.
    expect(PREVIEW_PANE).not.toMatch(/const BREAKPOINT_BUTTONS = \[/);
    expect(PREVIEW_PANE).toMatch(/function breakpointButtonsFor\(breakpoints(?::\s*Breakpoint\[\])?\)/);
    expect(PREVIEW_PANE).toContain('const BREAKPOINT_BUTTONS = React.useMemo(() => breakpointButtonsFor(breakpoints)');
  });

  test('every default breakpoint id maps to a command in breakpointButtonsFor', () => {
    const metaBlock = PREVIEW_PANE.slice(
      PREVIEW_PANE.indexOf('BREAKPOINT_META'),
      PREVIEW_PANE.indexOf('ALL_BREAKPOINTS_BUTTON'),
    );
    for (const bp of DEFAULT_BREAKPOINTS) {
      expect(metaBlock).toContain(bp.id);
    }
  });

  test('each breakpoint command id is referenced in PreviewPane', () => {
    for (const id of BREAKPOINT_COMMAND_IDS) {
      expect(PREVIEW_PANE).toContain(`'${id}'`);
    }
  });

  test('each breakpoint command id resolves in the registry', () => {
    for (const id of BREAKPOINT_COMMAND_IDS) {
      expect(BY_ID[id], `${id} must exist in the registry`).toBeDefined();
      expect(typeof BY_ID[id].label).toBe('string');
      expect(BY_ID[id].label.length).toBeGreaterThan(0);
    }
  });

  test('registry descriptions carry the same pinned widths as the default breakpoint list', () => {
    const byId = Object.fromEntries(DEFAULT_BREAKPOINTS.map((bp) => [bp.id, bp]));
    expect(BY_ID['showTabletBreakpoint'].description).toContain(`${byId['tablet'].maxWidth}px`);
    expect(BY_ID['showTabletBreakpoint'].label).not.toContain('px');
    expect(BY_ID['showMobileLandscapeBreakpoint'].description).toContain(`${byId['mobile-landscape'].maxWidth}px`);
    expect(BY_ID['showMobileLandscapeBreakpoint'].label).not.toContain('px');
    expect(BY_ID['showMobilePortraitBreakpoint'].description).toContain(`${byId['mobile-portrait'].maxWidth}px`);
    expect(BY_ID['showMobilePortraitBreakpoint'].label).not.toContain('px');
    // Desktop fills, so no width in either.
    expect(BY_ID['showDesktopBreakpoint'].label).not.toMatch(/\d+px/);
  });

  test('a breakpoint button and the style panel resolve to the identical width', () => {
    // breakpointButtonsFor() pins a button's canvas width to the breakpoint's own
    // maxWidth — the same number native-styles.ts turns into that
    // breakpoint's `(max-width: …)` media query. One field, not two.
    expect(PREVIEW_PANE).toMatch(/width:\s*bp\.maxWidth/);
  });

  test('buttons are wrapped in ShortcutTooltip and FloatingDelayGroup', () => {
    expect(PREVIEW_PANE).toContain('ShortcutTooltip');
    expect(PREVIEW_PANE).toContain('FloatingDelayGroup');
    // Both must appear inside the breakpoint-btns render, not just as imports.
    const buttonsBlock = PREVIEW_PANE.slice(PREVIEW_PANE.indexOf('breakpoint-btns'));
    expect(buttonsBlock).toContain('ShortcutTooltip');
    expect(buttonsBlock).toContain('FloatingDelayGroup');
  });

  test('tooltips open below the buttons (horizontal toolbar layout)', () => {
    // The breakpoint buttons are a horizontal row — tooltips must not open to
    // the right (the left-rail default) but below, where there is space.
    const buttonsBlock = PREVIEW_PANE.slice(PREVIEW_PANE.indexOf('breakpoint-btns'));
    expect(buttonsBlock).toContain('side="bottom"');
  });

  test('the keydown matcher does not treat "no shortcut matched" as a hit', () => {
    // A project-defined breakpoint (#211) has commandId: null (no registry
    // command to reserve). matchEvent also returns null for the vast
    // majority of keydown events — anything that isn't a registered
    // shortcut. Without an explicit early return, `BREAKPOINT_BUTTONS.find(d =>
    // d.commandId === cmd)` matches null against null and silently
    // switches the canvas to that breakpoint on almost every keypress.
    const onKeyStart = PREVIEW_PANE.search(/const onKey = \(e(?::\s*KeyboardEvent)?\)\s*=>\s*\{/);
    const onKeyBlock = PREVIEW_PANE.slice(
      onKeyStart,
      PREVIEW_PANE.indexOf('window.addEventListener(\'keydown\', onKey)'),
    );
    expect(onKeyBlock).toMatch(/if\s*\(\s*!cmd\s*\)\s*return/);
  });

  test('buttons have aria-label for accessible names', () => {
    expect(PREVIEW_PANE).toContain('aria-label');
    // The accessible names are derived from the registry, not hardcoded.
    expect(PREVIEW_PANE).toContain('BY_ID[commandId].label');
  });
});
