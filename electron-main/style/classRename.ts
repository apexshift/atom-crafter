import fs from 'node:fs';
import path from 'node:path';
import { CACHE_DIR } from '../../shared/canvasProtocol.ts';
import { classNameMessage, classNameProblem, isClassIdentifier, type BlockedSite, type ClassRenamePreview, type ClassSite } from '../../shared/classRename.ts';
import type { CssClassRenamePreviewResult, CssClassRenameRequest, CssMutationResult, CssRenameClassRequest } from '../../shared/ipcContracts.ts';
import { fileKind, lineExcerpt, renameClassInFile, type FileKind } from '../../engine/class/classUses.ts';
import { renameClassInCss } from '../../engine/css/renameClass.ts';
import { replaceProjectText } from '../documents/projectText.ts';
import { readMarkupClasses } from '../project/markupClasses.ts';
import { readProjectClasses } from '../project/projectClasses.ts';

const SKIP_DIRS = new Set(['node_modules', 'dist', 'release', CACHE_DIR]);
const MAX_BYTES = 1024 * 1024;
const MAX_DEPTH = 10;
const SHEET_IMPORT = /(?:\bimport\s*(?:[\w*{}\s,]+?\s*from\s*)?|@import\s+(?:url\(\s*)?)(["'])([^"'\n]+\.css)\1/g;

type ProjectFile = { abs: string; rel: string; kind: FileKind; text: string };
type Plan = { preview: ClassRenamePreview; writes: Array<{ abs: string; text: string }> };

const toPosix = (p: string): string => p.split(path.sep).join('/');

function projectFiles(root: string): ProjectFile[] {
  const out: ProjectFile[] = [];
  const walk = (dir: string, depth: number): void => {
    if (depth > MAX_DEPTH) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name)) walk(abs, depth + 1);
        continue;
      }
      const kind = entry.isFile() ? fileKind(entry.name) : null;
      if (!kind) continue;
      try {
        if (fs.statSync(abs).size > MAX_BYTES) continue;
        out.push({ abs, rel: toPosix(path.relative(root, abs)), kind, text: fs.readFileSync(abs, 'utf8') });
      } catch {
        continue;
      }
    }
  };
  walk(root, 0);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

function externalSheets(root: string, files: readonly ProjectFile[]): Map<string, string> {
  const modules = path.join(root, 'node_modules');
  const sheets = new Map<string, string>();
  for (const file of files) {
    for (const m of file.text.matchAll(SHEET_IMPORT)) {
      const spec = (m[2] ?? '').replace(/^~/, '');
      if (/^(\.|\/|[a-z]+:|@\/)/i.test(spec)) continue;
      const abs = path.join(modules, spec);
      const rel = toPosix(path.relative(root, abs));
      if (sheets.has(rel) || !abs.startsWith(modules + path.sep)) continue;
      if (fs.existsSync(path.resolve(path.dirname(file.abs), spec))) continue;
      try {
        sheets.set(rel, fs.readFileSync(abs, 'utf8'));
      } catch {
        continue;
      }
    }
  }
  return sheets;
}

function plan(root: string, from: string, to: string, skip: ReadonlySet<string>): Plan {
  const files = projectFiles(root);
  const rewrites: ClassSite[] = [];
  const blocked: BlockedSite[] = [];
  const writes: Plan['writes'] = [];
  for (const file of files) {
    const uses = renameClassInFile(file.text, file.kind, from, to);
    rewrites.push(...uses.rewrites.map((site) => ({ file: file.rel, ...site })));
    blocked.push(...uses.blocked.map((site) => ({ file: file.rel, ...site })));
    if (uses.text !== file.text && !skip.has(file.abs)) writes.push({ abs: file.abs, text: uses.text });
  }
  for (const [rel, css] of externalSheets(root, files)) {
    for (const line of renameClassInCss(css, from, to).lines) {
      blocked.push({ file: rel, line, excerpt: lineExcerpt(css, line), reason: 'external-stylesheet' });
    }
  }
  return { preview: { rewrites, blocked }, writes };
}

export function previewClassRename(root: string, { from, to }: CssClassRenameRequest): CssClassRenamePreviewResult {
  if (!isClassIdentifier(from)) return { ok: false, error: `.${from} is not a class name.` };
  const taken = new Set([...readProjectClasses(root), ...readMarkupClasses(root)]);
  const problem = classNameProblem(to, from, taken);
  if (problem) return { ok: false, error: classNameMessage(problem, to) };
  return { ok: true, preview: plan(root, from, to, new Set()).preview };
}

export function renameClass(root: string, { from, to, skip = [] }: CssRenameClassRequest): CssMutationResult {
  for (const name of [from, to]) {
    if (!isClassIdentifier(name)) return { ok: false, error: classNameMessage('invalid', name) };
  }
  if (from === to) return { ok: true, files: 0, occurrences: 0 };
  const { preview, writes } = plan(root, from, to, new Set(skip.map((p) => path.resolve(p))));
  for (const write of writes) replaceProjectText(root, write.abs, write.text);
  return { ok: true, files: writes.length, occurrences: preview.rewrites.length };
}
