export type ConflictPart =
  | { kind: 'same'; text: string }
  | { kind: 'clash'; ours: string; theirs: string; changedBy: 'ours' | 'theirs' | 'both'; merged?: string };

export type WireMergeClash = {
  path: string;
  ours: string | null;
  theirs: string | null;
  parts: ConflictPart[] | null;
};

export type WireConflictResult = {
  ok: false;
  conflicted: true;
  branch: string;
  from: string;
  files: WireMergeClash[];
  deleteAfter?: boolean;
};

export type ConflictPick = 'ours' | 'theirs' | 'merged' | 'both';
export type FilePicks = ConflictPick[];
export type AllPicks = Record<string, FilePicks>;
export type ConflictChoices = Record<string, 'ours' | 'theirs' | ConflictPick[]>;

export type ConflictHunk = {
  clash: ConflictPart & { kind: 'clash' };
  before: string | null;
  after: string | null;
};

function defaultPick(c: ConflictPart & { kind: 'clash' }): ConflictPick {
  if (c.merged != null) return 'merged';
  if (c.changedBy === 'theirs') return 'theirs';
  return 'ours';
}

export function initialConflictPicks(conflict: WireConflictResult): AllPicks {
  return Object.fromEntries(
    conflict.files.map((f) => {
      const clashes = (f.parts ?? []).filter(
        (p): p is ConflictPart & { kind: 'clash' } => p.kind === 'clash'
      );
      return [f.path, clashes.map(defaultPick)];
    })
  );
}

export function choicesForSend(conflict: WireConflictResult, picks: AllPicks): ConflictChoices {
  return Object.fromEntries(
    conflict.files.map((f) => {
      const list = picks[f.path] ?? [];
      if (!f.parts || !list.length) {
        return [f.path, list[0] === 'theirs' ? 'theirs' : 'ours'];
      }
      // Collapse to shorthand when every hunk picks the same simple side.
      if (list.every((p) => p === list[0]) && (list[0] === 'ours' || list[0] === 'theirs')) {
        return [f.path, list[0]];
      }
      return [f.path, list];
    })
  );
}

// One linear pass: each clash gets the last line of the part before it and the
// first line of the part after it. No per-hunk scan.
export function conflictHunks(parts: ConflictPart[]): ConflictHunk[] {
  const result: ConflictHunk[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.kind !== 'clash') continue;
    const prev = parts[i - 1];
    const next = parts[i + 1];
    const before =
      prev?.kind === 'same'
        ? (prev.text.split('\n').at(-1) ?? null)
        : null;
    const after =
      next?.kind === 'same'
        ? (next.text.split('\n')[0] ?? null)
        : null;
    // eslint-disable-next-line local/no-unvalidated-assertion
    result.push({ clash: p as ConflictPart & { kind: 'clash' }, before, after });
  }
  return result;
}

export function contestedIn(file: WireMergeClash): number {
  return (file.parts ?? []).filter(
    (p): p is ConflictPart & { kind: 'clash' } =>
      p.kind === 'clash' && p.changedBy === 'both' && p.merged == null
  ).length;
}
