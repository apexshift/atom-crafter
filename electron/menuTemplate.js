const { acceleratorFor } = require('../shared/shortcuts/registry.mjs');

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
 *
 * @param {boolean} isMac
 * @param {boolean} isDev
 * @param {boolean} soundEnabled
 * @param {(channel: string, payload?: unknown) => void} send
 * @param {{ onUpdateCheck?: () => void, onRelaunch?: () => void, onReload?: () => void }} [handlers]
 */
function menuTemplate(isMac, isDev, soundEnabled, send, handlers = {}) {
  const { onUpdateCheck = () => {}, onRelaunch = () => {}, onReload = () => {} } = handlers;
  return [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Interface Sounds',
          type: 'checkbox',
          checked: !!soundEnabled,
          click: (item) => send('menu:sound', item.checked),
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
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: acceleratorFor('undo'), click: () => send('menu:undo') },
        { label: 'Redo', accelerator: acceleratorFor('redo'), click: () => send('menu:redo') },
        { type: 'separator' },
        { role: 'cut' },
        { label: 'Copy', accelerator: acceleratorFor('copy'), click: () => send('menu:copy') },
        { label: 'Paste', accelerator: acceleratorFor('paste'), click: () => send('menu:paste') },
        { role: 'selectAll' },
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
            { role: 'toggleDevTools' },
            { type: 'separator' },
            { role: 'resetZoom' },
            { role: 'zoomIn' },
            { role: 'zoomOut' },
            { type: 'separator' },
            { role: 'togglefullscreen' },
          ],
        }
      : { role: 'viewMenu' },
    // Placeholders: an empty submenu doesn't render on macOS, so each holds one
    // disabled item until real commands land.
    { label: 'Browser', submenu: [{ label: 'Coming soon', enabled: false }] },
    { label: 'Managers', submenu: [{ label: 'Coming soon', enabled: false }] },
    { role: 'windowMenu' },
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

module.exports = { menuTemplate };
