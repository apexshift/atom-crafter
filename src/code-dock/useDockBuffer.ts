// consumer: CodeDock — the dock's editable buffer over the open page's source (#758).

import { useState } from 'react';

export type DockBufferInput = {
  /** Identifies the open page; a new key drops unapplied dock edits. */
  docKey: string;
  /** The page source as it is now — refreshed after every tree save. */
  source: string;
  /** Bumped by canvas edits made while the dock is open. */
  canvasSeq: number;
};

// What the dock's edits were typed over. Apply warns when the page moved on
// since: a tree save changed the source, or a canvas edit is still unsaved.
type Draft = { text: string; docKey: string; source: string; canvasSeq: number };

export function useDockBuffer({ docKey, source, canvasSeq }: DockBufferInput) {
  const [stored, setDraft] = useState<Draft | null>(null);
  // A draft typed on another page is dead the moment the page changes.
  const draft = stored?.docKey === docKey ? stored : null;
  return {
    value: draft?.text ?? source,
    isDirty: draft !== null,
    hasConflict: draft !== null && (draft.source !== source || draft.canvasSeq < canvasSeq),
    edit: (text: string) =>
      setDraft((d) =>
        d?.docKey === docKey ? { ...d, text } : { text, docKey, source, canvasSeq }
      ),
    /** Drop the draft (after Apply): show the source again. */
    clear: () => setDraft(null),
  };
}
