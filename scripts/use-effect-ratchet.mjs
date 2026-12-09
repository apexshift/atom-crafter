#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import { useEffectBanMessage } from './use-effect-hooks.mjs';

export const APPROVED_DIR = 'electron-renderer/framework';
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function calleeName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.name)) return expression.name.text;
  return null;
}

export function fileHasUseEffectCall(fileName, text) {
  const ext = path.extname(fileName);
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(ext));
  let found = false;
  function visit(node) {
    if (found) return;
    if (ts.isCallExpression(node) && calleeName(node.expression) === 'useEffect') found = true;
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
    if (rel === APPROVED_DIR || rel.startsWith(`${APPROVED_DIR}/`)) continue;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) walk(fullPath, rootDir, files);
    else if (EXTENSIONS.has(path.extname(entry))) files.push(fullPath);
  }
}

export function findUseEffectFiles(rootDir, scanDirs = ['electron-renderer']) {
  const offenders = [];
  for (const dir of scanDirs) {
    const files = [];
    walk(path.join(rootDir, dir), rootDir, files);
    for (const file of files) {
      if (fileHasUseEffectCall(file, readFileSync(file, 'utf8'))) {
        offenders.push(path.relative(rootDir, file).split(path.sep).join('/'));
      }
    }
  }
  offenders.sort();
  return offenders;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const baselinePath = fileURLToPath(new URL('./use-effect-ratchet.baseline.json', import.meta.url));
  const { maxCount } = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const offenders = findUseEffectFiles(rootDir);
  const count = offenders.length;

  if (count > maxCount) {
    console.error(
      `useEffect ratchet: found ${count} files, baseline is ${maxCount}.\n` +
        `${useEffectBanMessage()}\n` +
        `Files:\n${offenders.map((file) => `  - ${file}`).join('\n')}`,
    );
    process.exit(1);
  }

  if (count < maxCount) {
    console.log(
      `useEffect ratchet: ${count} files found, baseline is ${maxCount}. ` +
        `Lower "maxCount" in scripts/use-effect-ratchet.baseline.json to ${count} to lock in the improvement.`,
    );
  } else {
    console.log(`useEffect ratchet: ${count} files found, matching baseline.`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
