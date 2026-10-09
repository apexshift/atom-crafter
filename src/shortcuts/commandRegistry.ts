// consumer: CommandRegistry — keyboard shortcut dispatch table for the app's command palette
// CommandRegistry (#518) — thin id → handler map over SHORTCUTS.
// Not to be confused with UndoCommand (src/page/useUndoShortcuts.ts): that is
// the Command pattern for reversible edits; this is the palette's invoke surface.

import { BY_ID, SHORTCUTS, type Shortcut } from '../../shared/shortcuts/registry.ts';

type Handler = () => void;

const _handlers = new Map<string, Handler>();

/** Register `handler` for `id`. Replaces any prior registration. */
export function register(id: string, handler: Handler): void {
  _handlers.set(id, handler);
}

/**
 * Call the handler registered for `id`.
 *
 * Throws if `id` is not in SHORTCUTS — caller has a typo or stale reference.
 * Does nothing if the id is valid but no handler has been registered yet.
 */
export function invoke(id: string): void {
  if (!BY_ID[id]) {
    throw new Error(`CommandRegistry: unknown command id "${id}"`);
  }
  _handlers.get(id)?.();
}

/** Every command in the app — the SHORTCUTS array, not a copy. */
export function listCommands(): readonly Shortcut[] {
  return SHORTCUTS;
}

/** Look up a single command by id. Returns `undefined` for an unknown id. */
export function getCommand(id: string): Shortcut | undefined {
  return BY_ID[id];
}

/** True if a handler has been registered for `id`. */
export function isRegistered(id: string): boolean {
  return _handlers.has(id);
}

/** Remove all registered handlers. Test use only. */
export function _reset(): void {
  _handlers.clear();
}
