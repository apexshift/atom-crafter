// Async runner for engine-backed breakpoint actions (#214).
//
// Scans every file that holds a compiled style model, applies the pure
// transforms from breakpointActions.ts, persists atomcrafter.breakpoints.json, and
// returns one grouped { undo, redo } plus optional toast copy — the same shape
// usePageModel.pushCommand already records for multi-file CSS edits.
//
// Fail closed (#792): list/read/write errors throw (no success toast upstream);
// the breakpoint list is persisted only after model CSS writes succeed.

import { ipc } from '../ipc/ipc';
import { styleRepo, type StyleRepo } from '../repos/styleRepo';
import { digestForWrite } from '../repos/writeDigest.ts';
import { describeBreakpointChange, type Breakpoint } from './breakpointEditing';
import { DEFAULT_BREAKPOINTS, type ProjectBreakpointId } from '../../shared/breakpoints';
import {
  countRulesInFile,
  readAstroModels,
  readModelFromCss,
  summarizeDeleteImpact,
  transformAstroWithModels,
  transformFileText,
  transformModelCss,
  type FileImpact,
} from './breakpointActions';
import { breakpointDefsFrom } from '../style-panel/lib/native-styles';
import type { StyleModel } from '../style-panel/lib/style-model';
import type { UndoCommand } from '../page/history.ts';

export { mediaAttributionChanged } from '../style-panel/lib/native-styles';

export type BreakpointActionResult = {
  breakpoints: Breakpoint[];
  command: UndoCommand | null;
  toast?: { msg: string; kind: 'success' | 'info' | 'error' };
};

type ModelFile = { path: string; kind: 'css' | 'astro'; text: string; digest: string | null };

type Deps = { styleRepo: StyleRepo };
const realDeps: Deps = { styleRepo };

async function loadModelFiles(deps: Deps): Promise<ModelFile[]> {
  const listed = await ipc.breakpoints.listModelFiles();
  if (!listed.ok) {
    throw new Error(listed.error.message || 'Could not list compiled style model files.');
  }
  const listedFiles = listed.value?.files ?? [];
  const out: ModelFile[] = [];
  for (const f of listedFiles) {
    const read = await deps.styleRepo.readFile(f.path);
    if (!read.ok) {
      throw new Error(read.error.message || `Could not read ${f.path}.`);
    }
    if (typeof read.value?.css !== 'string') {
      throw new Error(`Could not read ${f.path}.`);
    }
    out.push({
      path: f.path,
      kind: f.kind,
      text: read.value.css,
      digest: typeof read.value.digest === 'string' ? read.value.digest : null,
    });
  }
  return out;
}

async function writeFiles(
  texts: Record<string, string>,
  base: Record<string, string | null>,
  deps: Deps,
): Promise<void> {
  for (const [filePath, css] of Object.entries(texts)) {
    const baseDigest = base[filePath];
    if (baseDigest === undefined) throw new Error('baseDigest is required');
    const parsed = digestForWrite(baseDigest);
    if (!parsed.ok) throw new Error(parsed.message);
    const res = await deps.styleRepo.writeFile({ filePath, css, baseDigest: parsed.digest });
    if (!res.ok) throw new Error(res.error.message);
    if (!res.value.ok) throw new Error(res.value.message);
    base[filePath] = res.value.digest;
  }
}

async function persistBreakpoints(list: Breakpoint[]): Promise<Breakpoint[]> {
  const res = await ipc.breakpoints.write({ breakpoints: list });
  if (!res.ok) throw new Error(res.error.message || 'Could not save breakpoints.');
  return list;
}

/** Write model CSS first; on failure restore prior texts. Persist JSON only after. */
async function commitModelWrites(
  before: Record<string, string>,
  after: Record<string, string>,
  next: Breakpoint[],
  deps: Deps,
  digests: Record<string, string | null>,
): Promise<void> {
  const paths = Object.keys(after);
  if (paths.length) {
    try {
      await writeFiles(after, digests, deps);
    } catch (err) {
      if (Object.keys(before).length) {
        try {
          await writeFiles(before, digests, deps);
        } catch (restoreErr) {
          const original = err instanceof Error ? err.message : String(err);
          const restoreMessage = restoreErr instanceof Error ? restoreErr.message : String(restoreErr);
          throw new Error(`${original} The previous styles could not be restored: ${restoreMessage}`);
        }
      }
      throw err;
    }
  }
  await persistBreakpoints(next);
}

function platformUndoHint(): string {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
    ? '⌘Z to revert'
    : 'Ctrl+Z to revert';
}

/** Scope the delete confirmation quotes ("affects N rules across M files"). */
export async function measureDeleteImpact(breakpointId: ProjectBreakpointId): Promise<{ rules: number; files: number }> {
  const files = await loadModelFiles(realDeps);
  // Prefer the on-disk list so counts match the project under edit.
  const listed = await ipc.breakpoints.read();
  const list = listed.ok && Array.isArray(listed.value) && listed.value.length
    ? listed.value
    : DEFAULT_BREAKPOINTS;
  const defs = breakpointDefsFrom(list);
  const impacts: FileImpact[] = files.map((f) => ({
    path: f.path,
    rules: countRulesInFile(f.text, f.kind, breakpointId, defs),
  }));
  return summarizeDeleteImpact(impacts);
}

/** How many compiled model files a width/reorder recompile would touch (#793). */
export async function measureRecompileImpact(): Promise<{ files: number }> {
  const files = await loadModelFiles(realDeps);
  return { files: files.length };
}

type Patch = { before: Record<string, string>; after: Record<string, string>; beforeBreakpoints: Breakpoint[]; afterBreakpoints: Breakpoint[] };

function commandFromPatch(
  label: string,
  patch: Patch,
  deps: Deps,
  digests: Record<string, string | null>,
): UndoCommand | null {
  const paths = Object.keys(patch.after);
  if (!paths.length && patch.beforeBreakpoints === patch.afterBreakpoints) return null;
  return {
    label,
    undo: async () => {
      await ipc.breakpoints.write({ breakpoints: patch.beforeBreakpoints });
      if (Object.keys(patch.before).length) await writeFiles(patch.before, digests, deps);
    },
    redo: async () => {
      await ipc.breakpoints.write({ breakpoints: patch.afterBreakpoints });
      if (Object.keys(patch.after).length) await writeFiles(patch.after, digests, deps);
    },
  };
}

function digestsFrom(files: ModelFile[]): Record<string, string | null> {
  const digests: Record<string, string | null> = {};
  for (const file of files) digests[file.path] = file.digest;
  return digests;
}

/** Base flip: recompile engine-owned CSS under the new cascade direction, toast, one undo. */
export async function runSetBase(
  current: Breakpoint[],
  next: Breakpoint[],
  label: string,
  deps: Deps = realDeps,
): Promise<BreakpointActionResult> {
  const files = await loadModelFiles(deps);
  const digests = digestsFrom(files);
  const oldDefs = breakpointDefsFrom(current);
  const newDefs = breakpointDefsFrom(next);
  // Capture models BEFORE flipping so root-level rules keep their old base id
  // (see style-model base-flip tests).
  const preserved = new Map<string, { kind: 'css' | 'astro'; text: string; model?: StyleModel; models?: Array<StyleModel | null> }>();
  for (const f of files) {
    if (f.kind === 'css') {
      const model = readModelFromCss(f.text, oldDefs);
      if (model) preserved.set(f.path, { kind: 'css', text: f.text, model });
    } else {
      preserved.set(f.path, { kind: 'astro', text: f.text, models: readAstroModels(f.text, oldDefs) });
    }
  }

  const beforeBreakpoints = current.map((bp) => ({ ...bp }));
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const [filePath, entry] of preserved) {
    let nextText: string | null = null;
    if (entry.kind === 'css' && entry.model) {
      nextText = transformModelCss(entry.text, { type: 'recompileWithModel', model: entry.model }, newDefs);
    } else if (entry.kind === 'astro' && entry.models) {
      nextText = transformAstroWithModels(entry.text, entry.models, newDefs);
    }
    if (nextText == null) continue;
    before[filePath] = entry.text;
    after[filePath] = nextText;
  }
  await commitModelWrites(before, after, next, deps, digests);

  return {
    breakpoints: next,
    command: commandFromPatch(describeBreakpointChange(current, next), {
      before,
      after,
      beforeBreakpoints,
      afterBreakpoints: next,
    }, deps, digests),
    toast: { msg: `Base changed to ${label} — ${platformUndoHint()}`, kind: 'info' },
  };
}

/**
 * Width / reorder / neighbor-affecting list edits (#793): read models under the
 * *old* media attribution, then recompile under the new list so values keyed by
 * id survive and disk `@media` matches the live list (always-recompile).
 */
export async function runMediaAffectingUpdate(
  current: Breakpoint[],
  next: Breakpoint[],
  deps: Deps = realDeps,
): Promise<BreakpointActionResult> {
  const files = await loadModelFiles(deps);
  const digests = digestsFrom(files);
  const oldDefs = breakpointDefsFrom(current);
  const newDefs = breakpointDefsFrom(next);
  const beforeBreakpoints = current.map((bp) => ({ ...bp }));

  const preserved = new Map<string, { kind: 'css' | 'astro'; text: string; model?: StyleModel; models?: Array<StyleModel | null> }>();
  for (const f of files) {
    if (f.kind === 'css') {
      const model = readModelFromCss(f.text, oldDefs);
      if (model) preserved.set(f.path, { kind: 'css', text: f.text, model });
    } else {
      preserved.set(f.path, { kind: 'astro', text: f.text, models: readAstroModels(f.text, oldDefs) });
    }
  }

  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const [filePath, entry] of preserved) {
    let nextText: string | null = null;
    if (entry.kind === 'css' && entry.model) {
      nextText = transformModelCss(entry.text, { type: 'recompileWithModel', model: entry.model }, newDefs);
    } else if (entry.kind === 'astro' && entry.models) {
      nextText = transformAstroWithModels(entry.text, entry.models, newDefs);
    }
    if (nextText == null) continue;
    before[filePath] = entry.text;
    after[filePath] = nextText;
  }
  await commitModelWrites(before, after, next, deps, digests);

  const filesTouched = Object.keys(after).length;
  return {
    breakpoints: next,
    command: commandFromPatch(describeBreakpointChange(current, next), {
      before,
      after,
      beforeBreakpoints,
      afterBreakpoints: next,
    }, deps, digests),
    toast: filesTouched
      ? { msg: `Updated compiled styles — ${platformUndoHint()}`, kind: 'info' }
      : undefined,
  };
}

/** Pause / unpause: recompile so paused tiers encode as never-matching media. */
export async function runPauseToggle(
  current: Breakpoint[],
  next: Breakpoint[],
  deps: Deps = realDeps,
): Promise<BreakpointActionResult> {
  const files = await loadModelFiles(deps);
  const digests = digestsFrom(files);
  const beforeBreakpoints = current.map((bp) => ({ ...bp }));
  const newDefs = breakpointDefsFrom(next);

  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const f of files) {
    const nextText = transformFileText(f.text, f.kind, { type: 'recompile' }, newDefs);
    if (nextText == null) continue;
    before[f.path] = f.text;
    after[f.path] = nextText;
  }
  await commitModelWrites(before, after, next, deps, digests);

  return {
    breakpoints: next,
    command: commandFromPatch(describeBreakpointChange(current, next), {
      before,
      after,
      beforeBreakpoints,
      afterBreakpoints: next,
    }, deps, digests),
  };
}

/** Plain destructive delete of a breakpoint's model values across every model file. */
export async function runDeleteBreakpoint(
  current: Breakpoint[],
  next: Breakpoint[],
  breakpointId: ProjectBreakpointId,
  deps: Deps = realDeps,
): Promise<BreakpointActionResult> {
  const files = await loadModelFiles(deps);
  const digests = digestsFrom(files);
  const beforeBreakpoints = current.map((bp) => ({ ...bp }));
  const oldDefs = breakpointDefsFrom(current);

  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const f of files) {
    const nextText = transformFileText(f.text, f.kind, { type: 'strip', breakpointId }, oldDefs);
    if (nextText == null) continue;
    before[f.path] = f.text;
    after[f.path] = nextText;
  }

  await commitModelWrites(before, after, next, deps, digests);

  return {
    breakpoints: next,
    command: commandFromPatch(describeBreakpointChange(current, next), {
      before,
      after,
      beforeBreakpoints,
      afterBreakpoints: next,
    }, deps, digests),
  };
}
