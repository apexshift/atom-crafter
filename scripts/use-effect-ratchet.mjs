#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import { BANNED_EFFECT_HOOKS, useEffectBanMessage } from './use-effect-hooks.mjs';

export const APPROVED_DIR = 'electron-renderer/framework';
const BANNED = new Set(BANNED_EFFECT_HOOKS);
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx']);

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

export function calleeName(expression) {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.name)) return expression.name.text;
  return null;
}

export function parseSource(fileName, text) {
  return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(path.extname(fileName)));
}

export function effectHookName(node) {
  if (!ts.isCallExpression(node)) return null;
  const name = calleeName(node.expression);
  return name !== null && BANNED.has(name) ? name : null;
}

export function fileHasUseEffectCall(fileName, text) {
  let found = false;
  function visit(node) {
    if (found) return;
    if (effectHookName(node) !== null) found = true;
    else ts.forEachChild(node, visit);
  }
  visit(parseSource(fileName, text));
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
    const rel = relativePath(rootDir, fullPath);
    if (rel === APPROVED_DIR || rel.startsWith(`${APPROVED_DIR}/`)) continue;
    const stat = statSync(fullPath);
    if (stat.isDirectory()) walk(fullPath, rootDir, files);
    else if (EXTENSIONS.has(path.extname(entry))) files.push(fullPath);
  }
}

export function listScannedFiles(rootDir, scanDirs = ['electron-renderer']) {
  const files = [];
  for (const dir of scanDirs) walk(path.join(rootDir, dir), rootDir, files);
  return files;
}

export function relativePath(rootDir, file) {
  return path.relative(rootDir, file).split(path.sep).join('/');
}

export function findUseEffectFiles(rootDir, scanDirs = ['electron-renderer']) {
  return listScannedFiles(rootDir, scanDirs)
    .filter((file) => fileHasUseEffectCall(file, readFileSync(file, 'utf8')))
    .map((file) => relativePath(rootDir, file))
    .sort();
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
