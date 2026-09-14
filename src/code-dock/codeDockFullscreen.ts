// Workspace fullscreen for the code dock (#110).
// isCodeFullscreenToggle was absorbed into the matcher seam (#150).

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
