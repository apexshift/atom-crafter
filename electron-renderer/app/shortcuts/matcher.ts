// The matcher seam (#150): the single place that decides whether a keypress
// belongs to a command.
//
// It is a **resolver**, not a per-command predicate: `matchEvent` answers with
// a command id or nothing, and each listener becomes one `switch` over that
// answer. The collision guard's invariant — no ties, no allowlist — is what
// makes a resolver single-valued.
//
// `commandIsActive` is the eventless entry point: it answers the same scope
// question for a command id, target and app mode, and `matchEvent` is defined
// in terms of it. The two agree because they share `scopeSatisfied`.
//
// Key matching follows ADR-0004: named keys and letters/digits compare `e.key`
// (case-insensitive for letters); letters and digits carried with `Alt` compare
// `e.code`, because Option produces a character and the produced key is the
// rewritten glyph. Modifier comparison is exact.
//
// `modal` is derived from the document rather than the target, because it asks
// "is an overlay up", not "did this press come from inside one". ADR-0001 and
// ADR-0008: the derivation is a role-plus-`aria-modal` query — an overlay is
// modal when it declares both what it is (role="dialog" or role="alertdialog")
// and that it has taken the screen (aria-modal="true"). The conjunction
// separates modal dialogs from popovers that carry role="dialog" without
// aria-modal, and from menus that carry role="menu".

import { SHORTCUTS } from '../../../shared/shortcuts/registry.ts';
import { isInTextField, isInCodeEditor, isOnActivatable } from './focus-context';

// ---------------------------------------------------------------------------
// App mode.
// ---------------------------------------------------------------------------

/**
 * The five app-mode booleans assembled once in `App` and published through
 * context. `modal` is the sixth scope term but is derived by the matcher
 * itself from the document, so it does not belong here.
 *
 * The React context that carries this value lives in `./appModeContext`, so
 * the matcher stays a pure function of its arguments with no React dependency.
 */
export type AppMode = {
  preview: boolean;
  cms: boolean;
  codeDock: boolean;
  codeFullscreen: boolean;
  drilledIn: boolean;
  /** Design System command and shortcut. Omitted means not entitled. */
  designSystem?: boolean;
};

// ---------------------------------------------------------------------------
// Modal detection.
// ---------------------------------------------------------------------------

// Role-plus-aria-modal: a modal dialog declares what it is (role) and that it
// has taken the screen (aria-modal). The conjunction separates a real modal
// from a popover that happens to carry role="dialog" without aria-modal, and
// from menus. See ADR-0008.
const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"],[role="alertdialog"][aria-modal="true"]';

export { MODAL_SELECTOR };

function isModalOpen(): boolean {
  return document.querySelector(MODAL_SELECTOR) !== null;
}

// ---------------------------------------------------------------------------
// Eventless entry point.
// ---------------------------------------------------------------------------

/**
 * Whether command `id` is active for the given target and app mode — the
 * scope conditions all satisfied and (in dev builds) `devOnly` not blocking.
 *
 * The resolver is defined in terms of this, so the scope question has one
 * answer regardless of how the command is invoked.
 */
export function commandIsActive(
  id: string,
  target: EventTarget | null,
  mode: AppMode
): boolean {
  const command = SHORTCUTS.find((c) => c.id === id);
  if (!command) return false;
  if (command.devOnly && !import.meta.env.DEV) return false;
  return scopeSatisfied(command.scope ?? [], target, mode, isModalOpen());
}

// ---------------------------------------------------------------------------
// Resolver.
// ---------------------------------------------------------------------------

/**
 * The command that owns this keypress, or `null` if none applies.
 *
 * Defined in terms of `commandIsActive`: for each command whose accelerator
 * matches the event, it asks `commandIsActive` whether the scope is satisfied
 * and returns the first id that passes both checks.
 */
/** Whether a command is offered in the palette and the shortcuts list. */
export function commandIsOffered(
  command: { scope?: readonly string[] },
  mode: AppMode,
): boolean {
  if (command.scope?.includes('design-system') && mode.designSystem !== true) return false;
  return true;
}

export function matchEvent(e: KeyboardEvent, mode: AppMode): string | null {
  // Compute modal once — every scope check for this event sees the same
  // document state, and `commandIsActive` would re-query on each call.
  const modal = isModalOpen();
  for (const command of SHORTCUTS) {
    if (command.devOnly && !import.meta.env.DEV) continue;
    for (const raw of command.keys) {
      if (!acceleratorMatchesEvent(raw, e)) continue;
      if (!scopeSatisfied(command.scope ?? [], e.target, mode, modal)) continue;
      return command.id;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Scope.
// ---------------------------------------------------------------------------

function scopeSatisfied(
  scope: readonly string[],
  target: EventTarget | null,
  mode: AppMode,
  modal: boolean
): boolean {
  for (const raw of scope) {
    if (!scopeTermSatisfied(raw, target, mode, modal)) return false;
  }
  return true;
}

function scopeTermSatisfied(
  raw: string,
  target: EventTarget | null,
  mode: AppMode,
  modal: boolean
): boolean {
  const negated = raw.startsWith('!');
  const term = negated ? raw.slice(1) : raw;

  switch (term) {
    // Focus-context terms — named with "not" already, so no polarity to apply.
    case 'not-in-text-field':  return !isInTextField(target);
    case 'not-in-code-editor': return !isInCodeEditor(target);
    case 'not-on-activatable': return !isOnActivatable(target);
    // App-mode terms — either polarity.
    case 'preview':        return negated ? !mode.preview        : mode.preview;
    case 'cms':            return negated ? !mode.cms            : mode.cms;
    case 'code-dock':      return negated ? !mode.codeDock       : mode.codeDock;
    case 'code-fullscreen':return negated ? !mode.codeFullscreen : mode.codeFullscreen;
    case 'drilled-in':     return negated ? !mode.drilledIn      : mode.drilledIn;
    case 'design-system':  return negated ? !mode.designSystem    : mode.designSystem === true;
    case 'modal':          return negated ? !modal               : modal;
    default:               return true;
  }
}

// ---------------------------------------------------------------------------
// Accelerator matching (ADR-0004).
// ---------------------------------------------------------------------------

type KeyKind = 'letter' | 'digit' | 'named' | 'punctuation';

type ParsedAcc = {
  cmdOrCtrl: boolean;
  cmd: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
  kind: KeyKind;
};

// Electron named key → browser KeyboardEvent.key.
const NAMED_KEYS: Record<string, string> = {
  enter: 'Enter',
  return: 'Enter',
  escape: 'Escape',
  esc: 'Escape',
  tab: 'Tab',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  space: ' ',
  plus: '+',
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  printscreen: 'PrintScreen',
  capslock: 'CapsLock',
  numlock: 'NumLock',
  scrolllock: 'ScrollLock',
};

const FUNCTION_KEY = /^f([1-9]|1\d|2[0-4])$/;
const PUNCTUATION = /^[~!@#$%^&*()_+\-=[\]{}\\|;:'",.<>/?`]$/;

function parseAccelerator(raw: string): ParsedAcc | null {
  const tokens = raw.split('+');
  let cmdOrCtrl = false, cmd = false, ctrl = false, alt = false, shift = false;
  let key: string | null = null;
  let kind: KeyKind | null = null;

  for (const token of tokens) {
    if (!token) return null;
    const lower = token.toLowerCase();
    if (lower === 'cmdorctrl' || lower === 'commandorcontrol') { cmdOrCtrl = true; continue; }
    if (lower === 'cmd' || lower === 'command') { cmd = true; continue; }
    if (lower === 'ctrl' || lower === 'control') { ctrl = true; continue; }
    if (lower === 'alt' || lower === 'option') { alt = true; continue; }
    if (lower === 'shift') { shift = true; continue; }
    if (lower === 'super' || lower === 'meta') { cmd = true; continue; }
    if (key !== null) return null;
    if (/^[A-Za-z]$/.test(token)) { key = token.toUpperCase(); kind = 'letter'; }
    else if (/^[0-9]$/.test(token)) { key = token; kind = 'digit'; }
    else if (NAMED_KEYS[lower] !== undefined) { key = NAMED_KEYS[lower]; kind = 'named'; }
    else if (FUNCTION_KEY.test(lower)) { key = lower.toUpperCase(); kind = 'named'; }
    else if (PUNCTUATION.test(token)) { key = token; kind = 'punctuation'; }
    else return null;
  }

  if (!key || !kind) return null;
  return { cmdOrCtrl, cmd, ctrl, alt, shift, key, kind };
}

function acceleratorMatchesEvent(raw: string, e: KeyboardEvent): boolean {
  const parsed = parseAccelerator(raw);
  if (!parsed) return false;

  // Exact modifier comparison (ADR-0004: AltGr sets both ctrl and alt, so an
  // Alt-only accelerator correctly fails when ctrlKey is also set).
  if (parsed.cmdOrCtrl) {
    if (!(e.metaKey || e.ctrlKey)) return false;
  } else {
    if (e.metaKey !== parsed.cmd) return false;
    if (e.ctrlKey !== parsed.ctrl) return false;
  }
  if (e.altKey !== parsed.alt) return false;
  if (e.shiftKey !== parsed.shift) return false;

  // Key comparison per ADR-0004.
  if (parsed.kind === 'named' || parsed.kind === 'punctuation') {
    return e.key === parsed.key;
  }
  if (parsed.alt) {
    // Letter or digit with Alt: Option produces a character, so match e.code.
    const code =
      parsed.kind === 'letter' ? `Key${parsed.key}` : `Digit${parsed.key}`;
    return e.code === code;
  }
  if (parsed.kind === 'letter') {
    // Shift only changes case; case-insensitive comparison absorbs it.
    return e.key.toUpperCase() === parsed.key;
  }
  // Digit, no Alt.
  return e.key === parsed.key;
}
