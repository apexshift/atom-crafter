import { copyClassRules } from '../../../../engine/css/copyClassRules.ts';
import type { ElementClassRenames } from '../../../../engine/page/elementClasses.ts';
import type { UndoExtender } from '../../../../engine/page/history.ts';
import type { StyleRepo } from '../../../platform/styleRepo.ts';

type SheetRepo = Pick<StyleRepo, 'listFiles' | 'readFile' | 'writeFile'>;

type SheetCopy = { path: string; before: string; after: string };

async function replaceSheet(repo: SheetRepo, path: string, expected: string, next: string): Promise<boolean> {
  const read = await repo.readFile(path);
  if (!read.ok || read.value.css !== expected) return false;
  const wrote = await repo.writeFile({ filePath: path, css: next, baseDigest: read.value.digest ?? null });
  return wrote.ok && wrote.value.ok;
}

export async function copyClassSheets(
  repo: SheetRepo,
  projectPath: string | undefined,
  renames: ElementClassRenames,
): Promise<UndoExtender | undefined> {
  const listed = await repo.listFiles(projectPath);
  if (!listed.ok) return undefined;
  const copies: SheetCopy[] = [];
  for (const { path } of listed.value.files) {
    const read = await repo.readFile(path);
    if (!read.ok) continue;
    const before = read.value.css;
    const after = copyClassRules(before, renames);
    if (after !== before && (await replaceSheet(repo, path, before, after))) copies.push({ path, before, after });
  }
  if (copies.length === 0) return undefined;
  return (edit) => ({
    ...edit,
    undo: async () => {
      await edit.undo();
      for (const c of copies) await replaceSheet(repo, c.path, c.after, c.before);
    },
    redo: async () => {
      await edit.redo();
      for (const c of copies) await replaceSheet(repo, c.path, c.before, c.after);
    },
  });
}
