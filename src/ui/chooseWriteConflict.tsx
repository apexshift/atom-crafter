import React from 'react';
import type { ReactNode } from 'react';
import Code from './Code.tsx';
import { confirmDialog } from './ConfirmDialog.tsx';

export type WriteConflictChoice = 'reload' | 'overwrite' | 'dismiss';

type Conflicted = {
  ok: false;
  code: 'conflict';
  message: string;
  diskDigest: string;
  diskText: string;
  localText: string;
};

type Failed = { ok: false; code: 'error'; message: string };

export type SavedWrite = { ok: true; digest: string; source?: string };

export type SettleResult =
  | { status: 'saved'; value: SavedWrite }
  | { status: 'reloaded' }
  | { status: 'dismissed' }
  | { status: 'failed'; message: string };

type Attempt = SavedWrite | Conflicted | Failed;

function conflictBody(diskText: string, editorText: string, filename: string | null, showDiff: boolean): ReactNode {
  if (!showDiff) return 'Reload keeps the copy on disk. Overwrite saves what you have open.';
  return (
    <div>
      <p>On disk</p>
      <Code text={diskText} filename={filename} maxHeight={180} />
      <p>In the editor</p>
      <Code text={editorText} filename={filename} maxHeight={180} />
    </div>
  );
}

export async function chooseWriteConflict(input: {
  diskText: string;
  editorText: string;
  filename?: string | null;
}): Promise<WriteConflictChoice> {
  const filename = input.filename ?? null;
  let showDiff = false;
  for (;;) {
    const answer = await confirmDialog({
      title: 'This file changed on disk',
      body: conflictBody(input.diskText, input.editorText, filename, showDiff),
      cancelLabel: 'Reload',
      secondaryLabel: 'Diff',
      confirmLabel: 'Overwrite',
      danger: true,
      dismissOnEscape: true,
    });
    if (answer === 'secondary') {
      showDiff = true;
      continue;
    }
    if (answer === true) return 'overwrite';
    if (answer === 'dismiss') return 'dismiss';
    return 'reload';
  }
}

export async function settleConflict(
  first: Attempt,
  actions: {
    filename?: string | null;
    reload: (conflict: Conflicted) => Promise<void>;
    overwrite: (diskDigest: string) => Promise<Attempt>;
  },
): Promise<SettleResult> {
  let result: Attempt = first;
  for (;;) {
    if (result.ok) return { status: 'saved', value: result };
    if (result.code !== 'conflict') return { status: 'failed', message: result.message };
    const choice = await chooseWriteConflict({
      diskText: result.diskText,
      editorText: result.localText,
      filename: actions.filename ?? null,
    });
    if (choice === 'dismiss') return { status: 'dismissed' };
    if (choice === 'reload') {
      await actions.reload(result);
      return { status: 'reloaded' };
    }
    result = await actions.overwrite(result.diskDigest);
  }
}
