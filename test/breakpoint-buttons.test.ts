// @vitest-environment node
// The four canvas breakpoint buttons (#162).
//
// The DEVICES array in PreviewPane now drives each button from a registry
// command id rather than a hand-written label-plus-digit title string.
// These tests are intentionally static — they read the source rather than
// mounting the component, because what they verify is authorship (the right
// data is written in the right place) rather than browser behaviour.

import { describe, test, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BY_ID } from '../shared/shortcuts/registry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREVIEW_PANE = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'panels', 'PreviewPane.jsx'),
  'utf8'
);

const BREAKPOINT_COMMAND_IDS = [
  'showDesktopBreakpoint',
  'showTabletBreakpoint',
  'showPhoneBreakpoint',
  'showAllBreakpoints',
] as const;

describe('breakpoint buttons — DEVICES array and accessible names', () => {
  test('the array no longer carries pre-formatted accelerator text', () => {
    // Old format: 'Desktop — 1', 'Tablet (768px) — 2', etc.
    expect(PREVIEW_PANE).not.toMatch(/—\s*[1-4]['"]/);
    // The old title property should not appear on the device objects.
    expect(PREVIEW_PANE).not.toMatch(/title:\s*['"]Desktop/);
    expect(PREVIEW_PANE).not.toMatch(/title:\s*['"]Tablet/);
    expect(PREVIEW_PANE).not.toMatch(/title:\s*['"]Phone/);
    expect(PREVIEW_PANE).not.toMatch(/title:\s*['"]Canvas/);
  });

  test('each breakpoint command id is present in the DEVICES array', () => {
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

  test('registry descriptions carry the pinned widths, not the accessible names', () => {
    expect(BY_ID['showTabletBreakpoint'].description).toContain('768px');
    expect(BY_ID['showTabletBreakpoint'].label).not.toContain('768px');
    expect(BY_ID['showPhoneBreakpoint'].description).toContain('375px');
    expect(BY_ID['showPhoneBreakpoint'].label).not.toContain('375px');
    // Desktop fills, so no width in either.
    expect(BY_ID['showDesktopBreakpoint'].label).not.toMatch(/\d+px/);
  });

  test('buttons are wrapped in ShortcutTooltip and FloatingDelayGroup', () => {
    expect(PREVIEW_PANE).toContain('ShortcutTooltip');
    expect(PREVIEW_PANE).toContain('FloatingDelayGroup');
    // Both must appear inside the device-btns render, not just as imports.
    const deviceBtnsBlock = PREVIEW_PANE.slice(PREVIEW_PANE.indexOf('device-btns'));
    expect(deviceBtnsBlock).toContain('ShortcutTooltip');
    expect(deviceBtnsBlock).toContain('FloatingDelayGroup');
  });

  test('tooltips open below the buttons (horizontal toolbar layout)', () => {
    // The breakpoint buttons are a horizontal row — tooltips must not open to
    // the right (the left-rail default) but below, where there is space.
    const deviceBtnsBlock = PREVIEW_PANE.slice(PREVIEW_PANE.indexOf('device-btns'));
    expect(deviceBtnsBlock).toContain('placement="bottom"');
  });

  test('buttons have aria-label for accessible names', () => {
    expect(PREVIEW_PANE).toContain('aria-label');
    // The accessible names are derived from the registry, not hardcoded.
    expect(PREVIEW_PANE).toContain('BY_ID[commandId].label');
  });
});
