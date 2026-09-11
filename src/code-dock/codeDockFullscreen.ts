// Workspace fullscreen for the code dock (#110).
// Pure key policy — App owns the boolean; this only answers "did this key mean that".

export type ModKey = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/** ⌘⇧Enter / Ctrl+Shift+Enter toggles expand ↔ restore only while the dock is open. */
export function isCodeFullscreenToggle(e: ModKey, codeOpen: boolean): boolean {
  if (!codeOpen) return false;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod || !e.shiftKey || e.altKey) return false;
  return e.key === 'Enter';
}

export type EscContext = {
  fullscreen: boolean;
  inPreview: boolean;
  findOpen: boolean;
};

/** Esc restores the dock. Preview overlay and ⌘F find still win. */
export function isCodeFullscreenEscape(
  e: { key: string },
  ctx: EscContext
): boolean {
  if (e.key !== 'Escape') return false;
  if (!ctx.fullscreen || ctx.inPreview || ctx.findOpen) return false;
  return true;
}
