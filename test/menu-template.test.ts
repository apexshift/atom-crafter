// @vitest-environment node
// The menu template as a pure function (#158).
//
// Four properties are asserted:
//   1. Every command-backed accelerator in the template equals the registry's
//      primary binding, for both platform values and both dev values,
//      with modifier order normalised before comparing.
//   2. Role items are named here as exempt rather than silently absent — they
//      carry OS-assigned accelerators that the app does not control and that
//      correctly have no registry entry.
//   3. Every send channel except `sound` resolves to a registry command id.
//   4. devOnly items appear only in dev builds.

import { describe, test, expect } from 'vitest';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import { acceleratorFor, BY_ID } from '../shared/shortcuts/registry.ts';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('./loadElectronTs.cjs');
installTsLoader();
const { menuTemplate } = require(path.join(__dirname, '..', 'electron', 'menuTemplate.ts'));
restoreTsLoader();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type MenuItem = {
  role?: string;
  label?: string;
  type?: string;
  accelerator?: string;
  click?: (item?: { checked: boolean }) => void;
  submenu?: MenuItem[];
  checked?: boolean;
};

/** Flatten a nested template into every leaf item (submenus are also included). */
function flatItems(items: MenuItem[]): MenuItem[] {
  const out: MenuItem[] = [];
  for (const item of items) {
    out.push(item);
    if (item.submenu) out.push(...flatItems(item.submenu));
  }
  return out;
}

/**
 * Role items — OS or Electron handles their accelerators; they are correctly
 * absent from the registry and must not be asked for.
 */
const ROLE_EXEMPT = new Set([
  'appMenu',
  'fileMenu',
  'editMenu',
  'viewMenu',
  'windowMenu',
  'close',
  'quit',
  'cut',
  'copy',
  'paste',
  'selectAll',
  'toggleDevTools',
  'resetZoom',
  'zoomIn',
  'zoomOut',
  'togglefullscreen',
]);

/**
 * Normalise modifier order so that `Shift+CmdOrCtrl+Z` and `CmdOrCtrl+Shift+Z`
 * compare equal. Electron treats the order as insignificant.
 */
const MODIFIER_ORDER = ['CmdOrCtrl', 'Cmd', 'Ctrl', 'Alt', 'AltGr', 'Shift', 'Super'];

function normalizeAccelerator(acc: string): string {
  const parts = acc.split('+');
  const mods = parts.filter((p) => MODIFIER_ORDER.includes(p));
  const key = parts.find((p) => !MODIFIER_ORDER.includes(p))!;
  const sorted = MODIFIER_ORDER.filter((m) => mods.includes(m));
  return [...sorted, key].join('+');
}

/** All four combinations of platform × dev that the menu branches on. */
const MATRIX = [
  { isMac: true, isDev: false },
  { isMac: true, isDev: true },
  { isMac: false, isDev: false },
  { isMac: false, isDev: true },
] as const;

const noopHandlers = { onUpdateCheck: () => {}, onRelaunch: () => {}, onReload: () => {}, onOpenCatalogue: () => {} };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('menu template', () => {
  test('every command-backed accelerator matches the registry', () => {
    for (const { isMac, isDev } of MATRIX) {
      // Build with a recording spy so each item's click can be invoked to
      // reveal which registry id it belongs to. The spy is shared; we read it
      // after each individual click and reset before the next.
      let capturedChannel: string | null = null;
      const spy = (channel: string) => { capturedChannel = channel; };

      for (const item of flatItems(menuTemplate(isMac, isDev, false, spy, noopHandlers))) {
        if (!item.accelerator) continue;

        // Role items are not command-backed; their accelerators belong to the OS.
        if (item.role && ROLE_EXEMPT.has(item.role)) continue;

        capturedChannel = null;
        if (typeof item.click === 'function') item.click({ checked: false });

        // Items that do not call `send` (the dev-only reloadAllCode / reloadWindow)
        // go through the `onRelaunch` / `onReload` handlers, not a channel. They
        // are verified separately in the "devOnly items" test.
        if (capturedChannel === null || capturedChannel === 'menu:sound') continue;

        // TS's control-flow narrowing doesn't see past the `item.click(...)`
        // call above (it can't know the closure reassigns capturedChannel),
        // so it still treats this branch as the `null` case above. The
        // explicit annotation re-widens it back to `string` — `never` is
        // assignable to anything, so this is a no-op at runtime.
        const channel: string = capturedChannel;
        const id = channel.replace(/^menu:/, '');
        expect(
          normalizeAccelerator(item.accelerator) === normalizeAccelerator(acceleratorFor(id)),
          `isMac=${isMac} isDev=${isDev}: "${item.label}" accelerator should equal acceleratorFor('${id}')`
        ).toBe(true);
      }
    }
  });

  test('role items are named as exempt from the registry check', () => {
    // Every role used in the template must be in ROLE_EXEMPT above, so that
    // adding a new role item does not silently slip past the accelerator check.
    for (const { isMac, isDev } of MATRIX) {
      const template = menuTemplate(isMac, isDev, false, () => {}, noopHandlers);
      for (const item of flatItems(template)) {
        if (!item.role) continue;
        expect(
          ROLE_EXEMPT.has(item.role),
          `role "${item.role}" is not in ROLE_EXEMPT — either add it there ` +
            `(if the OS owns its accelerator) or remove the role.`
        ).toBe(true);
      }
    }
  });

  test('every send channel except sound resolves to a registry id', () => {
    for (const { isMac, isDev } of MATRIX) {
      const channels: string[] = [];
      const spySend = (channel: string) => channels.push(channel);

      const template = menuTemplate(isMac, isDev, false, spySend, noopHandlers);
      for (const item of flatItems(template)) {
        if (typeof item.click === 'function') {
          // Pass a minimal menu-item object for the sound checkbox handler.
          item.click({ checked: true });
        }
      }

      for (const channel of channels) {
        if (channel === 'menu:sound') continue;
        const id = channel.replace(/^menu:/, '');
        expect(
          BY_ID[id],
          `isMac=${isMac} isDev=${isDev}: channel "${channel}" does not resolve to a registry id`
        ).toBeTruthy();
      }
    }
  });

  test('Open Widget Catalogue runs its handler', () => {
    let opened = 0;
    const template = menuTemplate(true, true, false, () => {}, { ...noopHandlers, onOpenCatalogue: () => opened++ });
    const item = flatItems(template).find((i) => i.label === 'Open Widget Catalogue');
    item!.click!();
    expect(opened).toBe(1);
  });

  test('a Developer menu exists only in dev builds and holds only AtomCrafter-development tools', () => {
    for (const isMac of [true, false]) {
      const devRaw: unknown = menuTemplate(isMac, true, false, () => {}, noopHandlers);
      const prodRaw: unknown = menuTemplate(isMac, false, false, () => {}, noopHandlers);
      if (!Array.isArray(devRaw)) throw new Error('menuTemplate must return an array');
      if (!Array.isArray(prodRaw)) throw new Error('menuTemplate must return an array');
      const dev = devRaw as MenuItem[];
      const prod = prodRaw as MenuItem[];
      const menu = dev.find((m) => m.label === 'Developer');
      expect(menu, `isMac=${isMac}: dev build should have a Developer menu`).toBeTruthy();
      expect(prod.some((m) => m.label === 'Developer')).toBe(false);
      expect(dev.findIndex((m) => m.label === 'Developer')).toBe(dev.findIndex((m) => m.label === 'Help') - 1);
      expect((menu!.submenu ?? []).map((i) => i.label)).toEqual(['Open Widget Catalogue', 'Open Registry Browser', 'Open Dependency Graph']);
      // Reload and devtools are constant tools: they stay in View.
      const viewLabels = (dev.find((m) => m.label === 'View')!.submenu ?? []).map((i) => i.label);
      expect(viewLabels).toEqual(expect.arrayContaining(['Reload All Code', 'Reload Window Only']));
    }
  });

  test('devOnly items appear only in dev builds', () => {
    const devIds = ['reloadAllCode', 'reloadWindow', 'openCatalogue'] as const;

    for (const { isMac } of [{ isMac: true }, { isMac: false }]) {
      const devTemplate = menuTemplate(isMac, true, false, () => {}, noopHandlers);
      const prodTemplate = menuTemplate(isMac, false, false, () => {}, noopHandlers);

      const devAccelerators = new Set(
        flatItems(devTemplate)
          .filter((i) => i.accelerator)
          .map((i) => i.accelerator!)
      );
      const prodAccelerators = new Set(
        flatItems(prodTemplate)
          .filter((i) => i.accelerator)
          .map((i) => i.accelerator!)
      );

      for (const id of devIds) {
        const acc = acceleratorFor(id);
        expect(
          devAccelerators.has(acc),
          `isMac=${isMac}: ${id} (${acc}) should appear in dev builds`
        ).toBe(true);
        expect(
          prodAccelerators.has(acc),
          `isMac=${isMac}: ${id} (${acc}) must not appear in production builds`
        ).toBe(false);
      }
    }
  });
});
