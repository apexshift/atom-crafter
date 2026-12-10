// Turns an Electron accelerator string into ordered display parts for the
// current platform. Returns parts rather than a joined string because chips
// render each part separately and a joined string would only have to be split
// again.
//
// Platform comes from the bridge (ipc.platform), never from navigator.platform.
// Pass ipc.platform at the call site; this function stays pure and testable.

export type Platform = 'darwin' | 'win32' | 'linux';

// Electron modifier tokens the registry may contain
const MODIFIER_TOKENS = new Set([
  'CmdOrCtrl', 'Command', 'Cmd',
  'Control', 'Ctrl',
  'Option', 'Alt', 'AltGr',
  'Shift',
  'Super',
]);

// Modifier token → display glyph, macOS.
// `Super` (the Windows key) is not a Mac modifier — it is absent so any
// accelerator containing it throws, matching the "unrecognised token is an
// error" rule.
const MAC_MODIFIER: Record<string, string> = {
  CmdOrCtrl: '⌘', Command: '⌘', Cmd: '⌘',
  Control: '⌃',  Ctrl: '⌃',
  Option: '⌥',   Alt: '⌥',  AltGr: '⌥',
  Shift: '⇧',
};

// Modifier token → display text, Windows / Linux
const WIN_MODIFIER: Record<string, string> = {
  CmdOrCtrl: 'Ctrl', Command: 'Ctrl', Cmd: 'Ctrl',
  Control: 'Ctrl',   Ctrl: 'Ctrl',
  Option: 'Alt',     Alt: 'Alt',  AltGr: 'AltGr',
  Shift: 'Shift',
  Super: 'Win',
};

// macOS convention: ⌃ ⌥ ⇧ ⌘
const MAC_MOD_ORDER = ['⌃', '⌥', '⇧', '⌘'];

// Windows/Linux convention: Ctrl Alt AltGr Shift Win
const WIN_MOD_ORDER = ['Ctrl', 'Alt', 'AltGr', 'Shift', 'Win'];

// Named key token → display, macOS
const MAC_KEY: Record<string, string> = {
  Plus: '+',   Space: 'Space',
  Tab: '⇥',    Backspace: '⌫', Delete: '⌦',   Insert: 'Insert',
  Return: '↩', Enter: '↩',
  Up: '↑',     Down: '↓', Left: '←', Right: '→',
  Home: '↖',   End: '↘',  PageUp: '⇞', PageDown: '⇟',
  Escape: '⎋', Esc: '⎋',
};

// Named key token → display, Windows/Linux
const WIN_KEY: Record<string, string> = {
  Plus: '+',    Space: 'Space',
  Tab: 'Tab',   Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins',
  Return: 'Enter', Enter: 'Enter',
  Up: '↑',      Down: '↓', Left: '←', Right: '→',
  Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  Escape: 'Esc', Esc: 'Esc',
};

const F_KEY = /^F([1-9]|1[0-9]|2[0-4])$/;

function resolveKey(token: string, platform: Platform): string {
  const map = platform === 'darwin' ? MAC_KEY : WIN_KEY;
  const named = map[token];
  if (named !== undefined) return named;
  if (/^[A-Za-z]$/.test(token)) return token.toUpperCase();
  if (/^[0-9]$/.test(token)) return token;
  if (token === '/' || token === '`' || token === '\\') return token;
  if (F_KEY.test(token)) return token;
  throw new Error(
    `acceleratorParts: unrecognised token "${token}" — ` +
      `add it to the key map in shared/shortcuts/acceleratorParts.ts`
  );
}

/**
 * Turns an Electron accelerator string (e.g. `Shift+CmdOrCtrl+Z`) into
 * display parts ordered by the platform's modifier convention.
 *
 * - macOS: ⌃ ⌥ ⇧ ⌘, then the key
 * - Windows/Linux: Ctrl Alt Shift Win, then the key
 *
 * Throws for any token that isn't a known modifier or renderable key, so a
 * typo fails loud rather than silently passing through to a chip.
 */
export function acceleratorParts(accelerator: string, platform: Platform): string[] {
  const tokens = accelerator.split('+');
  const modMap = platform === 'darwin' ? MAC_MODIFIER : WIN_MODIFIER;
  const modOrder = platform === 'darwin' ? MAC_MOD_ORDER : WIN_MOD_ORDER;

  const mods = new Set<string>();
  let key: string | undefined;

  for (const token of tokens) {
    if (MODIFIER_TOKENS.has(token)) {
      const display = modMap[token];
      if (!display) {
        throw new Error(
          `acceleratorParts: modifier "${token}" is not available on ${platform}`
        );
      }
      mods.add(display);
    } else {
      key = resolveKey(token, platform);
    }
  }

  if (key === undefined) {
    throw new Error(`acceleratorParts: no key token found in "${accelerator}"`);
  }

  const sortedMods = modOrder.filter((m) => mods.has(m));
  return [...sortedMods, key];
}
