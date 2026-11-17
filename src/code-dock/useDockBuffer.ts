// consumer: CodeDock — the dock's editable buffer over the open page's source (#758).

import { useSyncExternalStore } from 'react';
import {
  getDockDraft,
  setDockDraft,
  subscribeDockDraft,
  type DockDraft,
} from './dockDraft.ts';

export type DockBufferInput = {
  /** Identifies the open page; a new key hides unapplied dock edits. */
  docKey: string;
  /** The page source as it is now — refreshed after every tree save. */
  source: string;
  /** Bumped by canvas edits made while the dock is open. */
  canvasSeq: number;
};

function shown(stored: DockDraft | null, docKey: string): DockDraft | null {
  return stored?.docKey === docKey ? stored : null;
}

export function useDockBuffer({ docKey, source, canvasSeq }: DockBufferInput) {
  const stored = useSyncExternalStore(subscribeDockDraft, getDockDraft, getDockDraft);
  const draft = shown(stored, docKey);
  return {
    value: draft?.text ?? source,
    isDirty: draft !== null,
    hasConflict: draft !== null && (draft.source !== source || draft.canvasSeq < canvasSeq),
    edit: (text: string) => {
      const current = shown(getDockDraft(), docKey);
      setDockDraft(
        current
          ? { ...current, text }
          : { text, docKey, source, canvasSeq },
      );
    },
    /** Drop the draft (after Apply): show the source again. */
    clear: () => setDockDraft(null),
  };
}
