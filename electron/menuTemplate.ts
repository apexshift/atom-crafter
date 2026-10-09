import { acceleratorFor } from '../shared/shortcuts/registry.ts';
import type { MenuItem, MenuItemConstructorOptions } from 'electron';

/**
 * The native menu template as a pure value.
 *
 * `send` is the only way items communicate back to the main process: every
 * command-backed item calls `send('menu:<id>')`, and the sound checkbox calls
 * `send('menu:sound', item.checked)`. The caller owns the side effects that
 * follow — settings persistence, relaunch, window reload — and passes them
 * in as `handlers` so the template does not reach outside its own inputs.
 *
 * Role items (cut, selectAll, close, quit, etc.) keep their OS-assigned
 * accelerators; they are not in the registry and must not be asked for.
 */

export type MenuSend = (channel: string, payload?: unknown) => void;

export interface MenuHandlers {
  onUpdateCheck?: () => void;
  onRelaunch?: () => void;
  onReload?: () => void;
  onOpenCatalogue?: () => void;
  onOpenRegistryBrowser?: () => void;
  onOpenDepGraph?: () => void;
}

export function menuTemplate(
  isMac: boolean,
  isDev: boolean,
  soundEnabled: boolean,
  send: MenuSend,
  handlers: MenuHandlers = {}
): MenuItemConstructorOptions[] {
  const { onUpdateCheck = () => {}, onRelaunch = () => {}, onReload = () => {}, onOpenCatalogue = () => {}, onOpenRegistryBrowser = () => {}, onOpenDepGraph = () => {} } = handlers;
  return [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Interface Sounds',
          type: 'checkbox',
          checked: !!soundEnabled,
          click: (item: MenuItem) => send('menu:sound', item.checked),
        },
        { type: 'separator' },
        {
          label: 'Open Project…',
          accelerator: acceleratorFor('openProject'),
          click: () => send('menu:openProject'),
        },
        {
          label: 'Close Project',
          accelerator: acceleratorFor('closeProject'),
          click: () => send('menu:closeProject'),
        },
        { type: 'separator' },
        { label: 'Check for Updates…', click: onUpdateCheck },
        { type: 'separator' },
        isMac ? { role: 'close' as const } : { role: 'quit' as const },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: acceleratorFor('undo'), click: () => send('menu:undo') },
        { label: 'Redo', accelerator: acceleratorFor('redo'), click: () => send('menu:redo') },
        { type: 'separator' },
        { role: 'cut' as const },
        { label: 'Copy', accelerator: acceleratorFor('copy'), click: () => send('menu:copy') },
        { label: 'Paste', accelerator: acceleratorFor('paste'), click: () => send('menu:paste') },
        { role: 'selectAll' as const },
        { type: 'separator' },
        {
          label: 'Copy Selection',
          accelerator: acceleratorFor('copySelection'),
          click: () => send('menu:copySelection'),
        },
        {
          label: 'Insert Element…',
          accelerator: acceleratorFor('insert'),
          click: () => send('menu:insert'),
        },
      ],
    },
    isDev
      ? {
          label: 'View',
          submenu: [
            {
              label: 'Reload All Code',
              accelerator: acceleratorFor('reloadAllCode'),
              click: onRelaunch,
            },
            {
              label: 'Reload Window Only',
              accelerator: acceleratorFor('reloadWindow'),
              click: onReload,
            },
            { type: 'separator' },
            { role: 'toggleDevTools' as const },
            { type: 'separator' },
            { role: 'resetZoom' as const },
            { role: 'zoomIn' as const },
            { role: 'zoomOut' as const },
            { type: 'separator' },
            { role: 'togglefullscreen' as const },
          ],
        }
      : { role: 'viewMenu' as const },
    // Placeholders: an empty submenu doesn't render on macOS, so each holds one
    // disabled item until real commands land.
    { label: 'Browser', submenu: [{ label: 'Coming soon', enabled: false }] },
    { label: 'Managers', submenu: [{ label: 'Coming soon', enabled: false }] },
    { role: 'windowMenu' as const },
    // Dev builds only: views and tools used while developing AtomCrafter
    // itself, not the always-available reload/devtools tools that live in View.
    ...(isDev
      ? [
          {
            label: 'Developer',
            submenu: [
              {
                label: 'Open Widget Catalogue',
                accelerator: acceleratorFor('openCatalogue'),
                click: onOpenCatalogue,
              },
              {
                label: 'Open Registry Browser',
                accelerator: acceleratorFor('openRegistryBrowser'),
                click: onOpenRegistryBrowser,
              },
              {
                label: 'Open Dependency Graph',
                accelerator: acceleratorFor('openDepGraph'),
                click: onOpenDepGraph,
              },
            ],
          },
        ]
      : []),
    {
      label: 'Help',
      submenu: [
        {
          label: 'Keyboard Shortcuts',
          accelerator: acceleratorFor('showShortcuts'),
          click: () => send('menu:showShortcuts'),
        },
        {
          label: 'Open Tours Menu',
          accelerator: acceleratorFor('showTours'),
          click: () => send('menu:showTours'),
        },
      ],
    },
  ];
}
