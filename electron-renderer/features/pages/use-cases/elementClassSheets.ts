import { copyClassRules } from '../../../../engine/css/copyClassRules.ts';
import { removeClassRules } from '../../../../engine/css/removeClassRules.ts';
import { goneElementClasses, type ElementClassRenames } from '../../../../engine/page/elementClasses.ts';
import type { PageModel } from '../../../../engine/page/pageModel.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';
import { ELEMENT_SHEET, elementSheetPath, type ElementClass } from '../../../../shared/elementClass.ts';
import { ipc } from '../../../platform/ipc.ts';
import { cssImportStatement, withCssImport } from '../../../client/page/cssImport.ts';
import type { StyleRepo } from '../../../platform/styleRepo.ts';

type SheetRepo = Pick<StyleRepo, 'readFile' | 'writeFile'>;

export type DropClassRules = (gone: readonly ElementClass[]) => Promise<UndoExtender | undefined>;

async function replaceSheet(repo: SheetRepo, path: string, expected: string, next: string): Promise<boolean> {
  const read = await repo.readFile(path);
  if (!read.ok || read.value.css !== expected) return false;
  const wrote = await repo.writeFile({ filePath: path, css: next, baseDigest: read.value.digest ?? null });
  return wrote.ok && wrote.value.ok;
}

async function rewriteElementSheet(
  repo: SheetRepo,
  projectPath: string | undefined,
  rewrite: (css: string) => string,
): Promise<UndoExtender | undefined> {
  if (!projectPath) return undefined;
  const path = elementSheetPath(projectPath);
  const read = await repo.readFile(path);
  if (!read.ok) return undefined;
  const before = read.value.css;
  const after = rewrite(before);
  if (after === before || !(await replaceSheet(repo, path, before, after))) return undefined;
  return (edit) => ({
    ...edit,
    undo: async () => {
      await edit.undo();
      await replaceSheet(repo, path, after, before);
    },
    redo: async () => {
      await edit.redo();
      await replaceSheet(repo, path, before, after);
    },
  });
}

export function copyClassSheets(
  repo: SheetRepo,
  projectPath: string | undefined,
  renames: ElementClassRenames,
): Promise<UndoExtender | undefined> {
  return rewriteElementSheet(repo, projectPath, (css) => copyClassRules(css, renames));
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
): Promise<UndoExtender | undefined> {
  const kept = new Set(await usedElsewhere(gone));
  const names = new Set(gone.filter((name) => !kept.has(name)));
  if (names.size === 0) return undefined;
  return rewriteElementSheet(repo, projectPath, (css) => removeClassRules(css, names));
}

export function afterClassRuleDrop(
  drop: DropClassRules | undefined,
  model: PageModel | null | undefined,
  remove: (model: PageModel) => PageModel,
  apply: (extendUndo?: UndoExtender) => void,
): void {
  const gone = drop && model ? goneElementClasses(model, remove(model)) : [];
  if (!drop || gone.length === 0) return apply();
  void drop(gone).then(apply, () => apply());
}

export function importElementSheet(projectPath: string | undefined, openPath: string | null | undefined) {
  return (model: PageModel): PageModel => {
    if (!projectPath || !openPath?.startsWith(projectPath)) return model;
    const fromRel = openPath.slice(projectPath.length).replace(/^[/\\]+/, '');
    return withCssImport(model, cssImportStatement(fromRel, ELEMENT_SHEET));
  };
}
