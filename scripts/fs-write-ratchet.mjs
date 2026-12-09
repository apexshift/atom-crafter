#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import { BANNED_FS_CALLS, FS_WRITE_ALLOW_PREFIX, fsWriteBanMessage } from './fs-write-hosts.mjs';

const BANNED = new Set(BANNED_FS_CALLS);
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function calleeName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.name)) return expression.name.text;
  return null;
}

export function fileHasFsWriteCall(fileName, text) {
  const ext = path.extname(fileName);
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(ext));
  let found = false;
  function visit(node) {
    if (found) return;
    const name = ts.isCallExpression(node) ? calleeName(node.expression) : null;
    if (name !== null && BANNED.has(name)) found = true;
    else ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

function walk(dir, rootDir, files) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    const rel = path.relative(rootDir, fullPath).split(path.sep).join('/');
    if (`${rel}/`.startsWith(FS_WRITE_ALLOW_PREFIX)) continue;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) walk(fullPath, rootDir, files);
    else if (EXTENSIONS.has(path.extname(entry))) files.push(fullPath);
  }
}

export function findFsWriteFiles(rootDir, scanDirs = ['electron-main']) {
  const offenders = [];
  for (const dir of scanDirs) {
    const files = [];
    walk(path.join(rootDir, dir), rootDir, files);
    for (const file of files) {
      if (fileHasFsWriteCall(file, readFileSync(file, 'utf8'))) {
        offenders.push(path.relative(rootDir, file).split(path.sep).join('/'));
      }
    }
  }
  offenders.sort();
  return offenders;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const baselinePath = fileURLToPath(new URL('./fs-write-ratchet.baseline.json', import.meta.url));
  const { maxCount } = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const offenders = findFsWriteFiles(rootDir);
  const count = offenders.length;

  if (count > maxCount) {
    console.error(
      `fs-write ratchet: found ${count} files, baseline is ${maxCount}.\n` +
        `${fsWriteBanMessage()}\n` +
        `Files:\n${offenders.map((file) => `  - ${file}`).join('\n')}`,
    );
    process.exit(1);
  }

  if (count < maxCount) {
    console.log(
      `fs-write ratchet: ${count} files found, baseline is ${maxCount}. ` +
        `Lower "maxCount" in scripts/fs-write-ratchet.baseline.json to ${count} to lock in the improvement.`,
    );
  } else {
    console.log(`fs-write ratchet: ${count} files found, matching baseline.`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
