// @vitest-environment node
// The menu template as a pure function (#158).
//
// Five properties are asserted:
//   1. Every command-backed accelerator in the template equals the registry's
//      primary binding, for both platform values and both dev values,
//      with modifier order normalised before comparing.
//   2. Role items are named here as exempt rather than silently absent — they
//      carry OS-assigned accelerators that the app does not control and that
//      correctly have no registry entry.
//   3. Every send channel except `sound` resolves to a registry command id.
//   4. devOnly items appear only in dev builds.
//   5. A command scoped `not-in-text-field` has no native accelerator. The
//      menu item still sends its channel. The DOM matcher owns that key.

import { describe, test, expect } from 'vitest';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
import { acceleratorFor, BY_ID, INSPECTOR_MENU_IDS, MANAGER_MENU_IDS } from '../../shared/shortcuts/registry.ts';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
const { menuTemplate } = require(path.join(__dirname, '..', '..', 'electron-main', 'app', 'menuTemplate.ts'));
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

const noopHandlers = { onUpdateCheck: () => {}, onRelaunch: () => {}, onReload: () => {} };

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('menu template', () => {
  test('every command-backed accelerator matches the registry', () => {
    for (const { isMac, isDev } of MATRIX) {
      const sent: string[] = [];
      const spy = (channel: string) => { sent.push(channel); };

      for (const item of flatItems(menuTemplate(isMac, isDev, false, spy, noopHandlers))) {
        if (!item.accelerator) continue;

        // Role items are not command-backed; their accelerators belong to the OS.
        if (item.role && ROLE_EXEMPT.has(item.role)) continue;

        const before = sent.length;
        if (typeof item.click === 'function') item.click({ checked: false });
        const channel = sent.at(-1);
        if (sent.length === before || channel === undefined || channel === 'menu:sound') continue;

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

  test('a command that stands down in a text field has no native accelerator', () => {
    // The native menu cannot see focus. A binding scoped not-in-text-field
    // must stay on the DOM matcher, which can. Registering it here swallows
    // the key while the user is typing.
    const sent: string[] = [];
    const template = menuTemplate(true, true, false, (channel: string) => sent.push(channel), noopHandlers);
    const items = flatItems(template);
    for (const id of [...INSPECTOR_MENU_IDS, ...MANAGER_MENU_IDS]) {
      const command = BY_ID[id];
      const item = items.find((entry) => entry.label === command?.label);
      expect(item, id).toBeTruthy();
      if (command?.scope?.includes('not-in-text-field')) {
        expect(item?.accelerator, id).toBeUndefined();
      } else {
        expect(item?.accelerator, id).toBe(acceleratorFor(id));
      }
      item?.click?.({ checked: false });
      expect(sent.at(-1), id).toBe(`menu:${id}`);
    }
  });

  test('View keeps reload, and there is no Developer menu', () => {
    for (const isMac of [true, false]) {
      const devRaw: unknown = menuTemplate(isMac, true, false, () => {}, noopHandlers);
      const prodRaw: unknown = menuTemplate(isMac, false, false, () => {}, noopHandlers);
      if (!Array.isArray(devRaw)) throw new Error('menuTemplate must return an array');
      if (!Array.isArray(prodRaw)) throw new Error('menuTemplate must return an array');
      const dev = devRaw as MenuItem[];
      const prod = prodRaw as MenuItem[];
      expect(dev.some((m) => m.label === 'Developer'), `isMac=${isMac}: dev build has no Developer menu`).toBe(false);
      expect(prod.some((m) => m.label === 'Developer'), `isMac=${isMac}: production has no Developer menu`).toBe(false);
      const labels = flatItems(dev).map((i) => i.label);
      expect(labels).toEqual(expect.arrayContaining(['Reload All Code', 'Reload Window Only']));
      const gone = ['Open Widget Catalogue', 'Open Registry Browser', 'Open Dependency Graph'];
      for (const name of gone) expect(labels, name).not.toContain(name);
      const view = dev.find((m) => m.label === 'View');
      expect((view?.submenu ?? []).some((i) => i.role === 'toggleDevTools')).toBe(true);
      expect(dev.some((m) => m.label === 'Browser')).toBe(false);
      expect(labels).not.toContain('Coming soon');
      const inspector = dev.find((m) => m.label === 'Inspector');
      const managers = dev.find((m) => m.label === 'Managers');
      expect((inspector?.submenu ?? []).map((i) => i.label)).toEqual(
        INSPECTOR_MENU_IDS.map((id) => BY_ID[id]?.label),
      );
      expect((managers?.submenu ?? []).map((i) => i.label)).toEqual(
        MANAGER_MENU_IDS.map((id) => BY_ID[id]?.label),
      );
    }
  });

  test('devOnly items appear only in dev builds', () => {
    const devIds = ['reloadAllCode', 'reloadWindow'] as const;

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
