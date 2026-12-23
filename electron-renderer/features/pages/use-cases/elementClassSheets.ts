import { removeClassRules } from '../../../../engine/css/removeClassRules.ts';
import { isElementStylesheetPath } from '../../../../shared/cascadeLayers.ts';
import { goneElementClasses } from '../../../../engine/page/elementClasses.ts';
import type { PageModel } from '../../../../engine/page/pageModel.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';
import type { ElementClass } from '../../../../shared/elementClass.ts';
import { ipc } from '../../../platform/ipc.ts';
import { syncStyleDoc } from '../../../platform/styleDocSync.ts';
import type { StyleRepo } from '../../../platform/styleRepo.ts';

type SheetRepo = Pick<StyleRepo, 'listFiles' | 'readFile' | 'writeFile'>;

type SheetChange = { path: string; before: string; after: string };

export type ClassRuleDrop = { names: ReadonlySet<string>; extendUndo?: UndoExtender | undefined };
export type DropClassRules = (gone: readonly ElementClass[]) => Promise<ClassRuleDrop>;

async function replaceSheet(repo: SheetRepo, path: string, expected: string, next: string): Promise<boolean> {
  const read = await repo.readFile(path);
  if (!read.ok || read.value.css !== expected) return false;
  const wrote = await repo.writeFile({ filePath: path, css: next, baseDigest: read.value.digest ?? null });
  if (!wrote.ok || !wrote.value.ok) return false;
  syncStyleDoc(path, next, wrote.value.digest);
  return true;
}

async function rewriteSheets(
  repo: SheetRepo,
  projectPath: string | undefined,
  rewrite: (css: string) => string,
  include: (path: string) => boolean = () => true,
): Promise<UndoExtender | undefined> {
  const listed = await repo.listFiles(projectPath);
  if (!listed.ok) return undefined;
  const changes: SheetChange[] = [];
  for (const { path } of listed.value.files) {
    if (!include(path)) continue;
    const read = await repo.readFile(path);
    if (!read.ok) continue;
    const before = read.value.css;
    const after = rewrite(before);
    if (after !== before && (await replaceSheet(repo, path, before, after))) changes.push({ path, before, after });
  }
  if (changes.length === 0) return undefined;
  return extendWithSheets(repo, changes);
}

function extendWithSheets(repo: SheetRepo, changes: readonly SheetChange[]): UndoExtender {
  return (edit) => ({
    ...edit,
    undo: async () => {
      await edit.undo();
      for (const change of changes) await replaceSheet(repo, change.path, change.after, change.before);
    },
    redo: async () => {
      await edit.redo();
      for (const change of changes) await replaceSheet(repo, change.path, change.before, change.after);
    },
  });
}

export type SheetText = { readonly path: string; readonly css: string };

export async function readStyleSheets(repo: SheetRepo, projectPath: string | undefined): Promise<SheetText[]> {
  const listed = await repo.listFiles(projectPath);
  if (!listed.ok) return [];
  const out: SheetText[] = [];
  for (const file of listed.value.files) {
    const read = await repo.readFile(file.path);
    if (!read.ok) continue;
    out.push({ path: file.path, css: read.value.css });
  }
  return out;
}

export async function readElementSheets(repo: SheetRepo, projectPath: string | undefined): Promise<SheetText[]> {
  return (await readStyleSheets(repo, projectPath)).filter((sheet) => isElementStylesheetPath(sheet.path));
}

export async function commitSheetEdits(
  repo: SheetRepo,
  before: readonly SheetText[],
  after: readonly SheetText[],
): Promise<UndoExtender | undefined> {
  const prior = new Map(before.map((sheet) => [sheet.path, sheet.css]));
  const changes: SheetChange[] = [];
  for (const sheet of after) {
    const was = prior.get(sheet.path);
    if (was === sheet.css) continue;
    if (was === undefined) {
      const wrote = await repo.writeFile({ filePath: sheet.path, css: sheet.css, baseDigest: null });
      if (wrote.ok && wrote.value.ok) {
        syncStyleDoc(sheet.path, sheet.css, wrote.value.digest);
        changes.push({ path: sheet.path, before: '', after: sheet.css });
      }
      continue;
    }
    if (await replaceSheet(repo, sheet.path, was, sheet.css)) {
      changes.push({ path: sheet.path, before: was, after: sheet.css });
    }
  }
  if (changes.length === 0) return undefined;
  return extendWithSheets(repo, changes);
}

export type ClassesUsedElsewhere = (names: readonly ElementClass[]) => Promise<readonly string[]>;

export function classesUsedElsewhere(pagePath: string | null): ClassesUsedElsewhere {
  return async (names) => {
    if (!pagePath) throw new Error('No page open');
    const used = await ipc.project.classesUsedElsewhere({ names: [...names], except: pagePath });
    if (!used.ok) throw new Error(used.error.message);
    return used.value;
  };
}

export async function dropClassRules(
  repo: SheetRepo,
  usedElsewhere: ClassesUsedElsewhere,
  projectPath: string | undefined,
  gone: readonly ElementClass[],
): Promise<ClassRuleDrop> {
  const kept = new Set(await usedElsewhere(gone));
  const names = new Set(gone.filter((name) => !kept.has(name)));
  if (names.size === 0) return { names };
  return { names, extendUndo: await rewriteSheets(repo, projectPath, (css) => removeClassRules(css, names), isElementStylesheetPath) };
}

export function afterClassRuleDrop(
  drop: DropClassRules | undefined,
  model: PageModel | null | undefined,
  remove: (model: PageModel) => PageModel,
  apply: (drop?: ClassRuleDrop) => void,
): void {
  const gone = drop && model ? goneElementClasses(model, remove(model)) : [];
  if (!drop || gone.length === 0) return apply();
  void drop(gone).then(apply, () => apply());
}
