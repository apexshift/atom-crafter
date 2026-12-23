import { acceleratorFor, BY_ID, INSPECTOR_MENU_IDS, MANAGER_MENU_IDS } from '../../shared/shortcuts/registry.ts';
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

function commandItems(ids: readonly string[], send: MenuSend): MenuItemConstructorOptions[] {
  return ids.map((id) => {
    const command = BY_ID[id];
    // The native menu cannot see the caret. A binding scoped
    // `not-in-text-field` stays on the DOM matcher, which can.
    const accelerator = command?.scope?.includes('not-in-text-field')
      ? undefined
      : acceleratorFor(id);
    return {
      label: command?.label ?? id,
      ...(accelerator ? { accelerator } : {}),
      click: () => send(`menu:${id}`),
    };
  });
}

export interface MenuHandlers {
  onUpdateCheck?: () => void;
  onRelaunch?: () => void;
  onReload?: () => void;
}

export function menuTemplate(
  isMac: boolean,
  isDev: boolean,
  soundEnabled: boolean,
  send: MenuSend,
  handlers: MenuHandlers = {}
): MenuItemConstructorOptions[] {
  const { onUpdateCheck = () => {}, onRelaunch = () => {}, onReload = () => {} } = handlers;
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
        { label: 'Cut', accelerator: acceleratorFor('cut'), click: () => send('menu:cut') },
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
    { label: 'Inspector', submenu: commandItems(INSPECTOR_MENU_IDS, send) },
    { label: 'Managers', submenu: commandItems(MANAGER_MENU_IDS, send) },
    { role: 'windowMenu' as const },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Keyboard Shortcuts',
          accelerator: acceleratorFor('showShortcuts'),
          click: () => send('menu:showShortcuts'),
        },
      ],
    },
  ];
}
