// consumer: Apply-on-exit dialog (#595) — dirty path list capped, then "+N more".

const DIRTY_PATH_CAP = 8;

/** Dialog body for a dirty leave: count, up to 8 project-relative paths, then "+N more". */
export function dirtyLeaveBody(rels: readonly string[]): string {
  const shown = rels.slice(0, DIRTY_PATH_CAP);
  const more = rels.length - shown.length;
  return [
    `${rels.length === 1 ? '1 file has' : `${rels.length} files have`} unsaved edits:`,
    ...shown.map((rel) => `• ${rel}`),
    ...(more > 0 ? [`+${more} more`] : []),
  ].join('\n');
}
