// Moving a component file between folders under src/components.
//
// Importers are rewritten while the file is still at its old path, then the
// file's own relative imports are re-aimed, and only then does it move. A
// second move has to resolve the same files the first one pointed at.

import fs from 'node:fs';
import path from 'node:path';
import { parseProjectRoot, type ProjectRoot } from '../../shared/domain/paths.ts';
import { IMPORT_RE, aliasMap, resolveSpec } from '../content/cmsRefs.ts';
import { confine } from '../documents/confine.ts';
import { mkdirRecorded } from '../documents/ownWrite.ts';
import { digestOf, projectFs } from '../documents/projectFs.ts';
import { assertInProject } from '../documents/inProject.ts';
import { parseComponentFolder } from './componentFile.ts';

const CODE_EXT = /\.(astro|[cm]?[jt]sx?)$/i;
const toPosix = (p: string): string => p.split(path.sep).join('/');

export type MoveComponentFileOpts = {
  projectPath: string;
  fromPath: string;
  folder: string;
  markWrite?: (filePath: string) => void;
};

export type MoveComponentFileResult = {
  path: string;
  rel: string;
};

function walkCodeFiles(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkCodeFiles(full, out);
    else if (CODE_EXT.test(entry.name)) out.push(full);
  }
  return out;
}

function relativeSpec(fromFile: string, toFile: string): string {
  let rel = toPosix(path.relative(path.dirname(fromFile), toFile));
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

function relInProject(projectPath: string, file: string): string {
  return toPosix(path.relative(projectPath, path.resolve(file)));
}

function saveText(root: ProjectRoot, rel: string, text: string, baseText: string): void {
  const written = projectFs.write(root, rel, Buffer.from(text, 'utf8'), {
    baseDigest: digestOf(Buffer.from(baseText, 'utf8')),
  });
  if (!written.ok) throw new Error(written.error.message);
}

function rewriteResolvedSpec(match: string, indent: string, clause: string, spec: string, rel: string): string {
  const quote = match.includes(`'${spec}'`) ? "'" : '"';
  const semi = /['"]\s*;/.test(match) ? ';' : '';
  const nl = match.endsWith('\r\n') ? '\r\n' : match.endsWith('\n') ? '\n' : '';
  return `${indent}import ${clause} from ${quote}${rel}${quote}${semi}${nl}`;
}

export function moveComponentFile({ projectPath, fromPath, folder, markWrite }: MoveComponentFileOpts): MoveComponentFileResult {
  const mark = markWrite ?? (() => {});
  const destFolder = parseComponentFolder(folder);
  const sourceAbs = assertInProject(fromPath, projectPath);
  if (!fs.existsSync(sourceAbs) || !fs.statSync(sourceAbs).isFile()) {
    throw new Error('That component no longer exists.');
  }

  const componentsDir = path.resolve(projectPath, 'src', 'components');
  const destDir = path.resolve(componentsDir, ...destFolder.split('/').filter(Boolean));
  if (destDir !== componentsDir && !destDir.startsWith(componentsDir + path.sep)) {
    throw new Error('Invalid destination.');
  }
  const destAbs = path.join(destDir, path.basename(sourceAbs));
  if (path.resolve(sourceAbs) === path.resolve(destAbs)) {
    return { path: sourceAbs, rel: relInProject(projectPath, sourceAbs) };
  }
  if (fs.existsSync(destAbs)) {
    throw new Error('A file with that name already exists there.');
  }
  const parsedRoot = parseProjectRoot(path.resolve(projectPath));
  if (!parsedRoot.ok) throw new Error(parsedRoot.error.message);
  const root = parsedRoot.value;
  const placed = confine(root, relInProject(projectPath, destAbs));
  if (!placed.ok) throw new Error(placed.error.message);

  const aliases = aliasMap(projectPath);
  const srcDir = path.join(projectPath, 'src');
  for (const file of walkCodeFiles(srcDir)) {
    if (path.resolve(file) === path.resolve(sourceAbs)) continue;
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (!text.includes('import')) continue;
    IMPORT_RE.lastIndex = 0;
    const next = text.replace(IMPORT_RE, (match: string, indent: string, clause: string, spec: string) => {
      const resolved = resolveSpec(spec, file, aliases);
      if (!resolved.some((hit) => path.resolve(hit) === path.resolve(sourceAbs))) return match;
      return rewriteResolvedSpec(match, indent, clause, spec, relativeSpec(file, destAbs));
    });
    if (next === text) continue;
    mark(file);
    saveText(root, relInProject(projectPath, file), next, text);
  }

  const original = fs.readFileSync(sourceAbs, 'utf8');
  let sourceText = original;
  const fromDir = path.dirname(sourceAbs);
  const toDir = path.dirname(destAbs);
  if (fromDir !== toDir) {
    sourceText = sourceText.replace(
      /(import\s[^'"]*?from\s*['"])(\.\.?\/[^'"]+)(['"])/g,
      (_m: string, pre: string, spec: string, post: string) => {
        const abs = path.resolve(fromDir, spec);
        let rel = toPosix(path.relative(toDir, abs));
        if (!rel.startsWith('.')) rel = './' + rel;
        return pre + rel + post;
      },
    );
  }
  if (sourceText !== original) {
    mark(sourceAbs);
    saveText(root, relInProject(projectPath, sourceAbs), sourceText, original);
  }

  mark(sourceAbs);
  mark(destAbs);
  mkdirRecorded(path.dirname(path.join(fs.realpathSync(root), ...placed.value.split('/'))));
  const moved = projectFs.move(
    root,
    relInProject(projectPath, sourceAbs),
    relInProject(projectPath, destAbs),
  );
  if (!moved.ok) throw new Error(moved.error.message);
  return { path: destAbs, rel: relInProject(projectPath, destAbs) };
}
