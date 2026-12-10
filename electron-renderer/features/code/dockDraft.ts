// consumer: CodeDock and page/IDE leave — the dock's unapplied text, kept
// outside the dock component so a page change or IDE entry can ask first.

export type DockDraft = {
  docKey: string;
  text: string;
  source: string;
  canvasSeq: number;
};

export type DockDraftChoice = 'apply' | 'discard' | 'cancel';

type DockDraftGate = {
  ask: (conflict: boolean) => Promise<DockDraftChoice>;
  apply: (text: string) => Promise<void>;
  liveSource: () => string | undefined;
  liveCanvasSeq: () => number;
};

let draft: DockDraft | null = null;
let gate: DockDraftGate | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeDockDraft(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDockDraft(): DockDraft | null {
  return draft;
}

export function setDockDraft(next: DockDraft | null): void {
  draft = next;
  emit();
}

export function registerDockDraftGate(next: DockDraftGate | null): void {
  gate = next;
}

export function resetDockDraftForTests(): void {
  draft = null;
  gate = null;
  emit();
}

/** Apply the dock draft in place. A conflicting page asks first. */
export async function saveDockDraft(): Promise<boolean> {
  if (!draft || !gate) return false;
  const pending = draft;
  const conflict = pending.source !== gate.liveSource() || pending.canvasSeq < gate.liveCanvasSeq();
  if (conflict && (await gate.ask(true)) !== 'apply') return false;
  await gate.apply(pending.text);
  if (draft === pending) setDockDraft(null);
  return true;
}

/** True when the caller may leave the draft's page. Cancel leaves the draft. */
export async function releaseDockDraft(
  reason: 'page' | 'ide',
  nextDocKey: string | null,
): Promise<boolean> {
  if (!draft) return true;
  if (reason === 'page' && nextDocKey === draft.docKey) return true;
  if (!gate) return false;
  const pending = draft;
  const conflict = pending.source !== gate.liveSource() || pending.canvasSeq < gate.liveCanvasSeq();
  const choice = await gate.ask(conflict);
  if (choice === 'cancel') return false;
  if (choice === 'apply') await gate.apply(pending.text);
  if (draft === pending) setDockDraft(null);
  return true;
}
