#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

export const IPC_HANDLE_HOST = 'electron-main/ipcHandle.ts';
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function isIpcMainHandle(expression) {
  return (
    ts.isPropertyAccessExpression(expression) &&
    expression.name.text === 'handle' &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'ipcMain'
  );
}

export function countIpcMainHandleCalls(fileName, text) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(path.extname(fileName)));
  let count = 0;
  function visit(node) {
    if (ts.isCallExpression(node) && isIpcMainHandle(node.expression)) count += 1;
    ts.forEachChild(node, visit);
  }
  visit(source);
  return count;
}

function walk(dir, files) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    if (statSync(fullPath).isDirectory()) walk(fullPath, files);
    else if (EXTENSIONS.has(path.extname(entry))) files.push(fullPath);
  }
}

export function findIpcMainHandleCalls(rootDir, scanDirs = ['electron-main']) {
  const byFile = {};
  for (const dir of scanDirs) {
    const files = [];
    walk(path.join(rootDir, dir), files);
    for (const file of files) {
      const rel = path.relative(rootDir, file).split(path.sep).join('/');
      if (rel === IPC_HANDLE_HOST) continue;
      const count = countIpcMainHandleCalls(file, readFileSync(file, 'utf8'));
      if (count > 0) byFile[rel] = count;
    }
  }
  return byFile;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const baselinePath = fileURLToPath(new URL('./ipc-handle-ratchet.baseline.json', import.meta.url));
  const { maxCount } = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const byFile = findIpcMainHandleCalls(rootDir);
  const count = Object.values(byFile).reduce((sum, n) => sum + n, 0);

  if (count > maxCount) {
    const lines = Object.entries(byFile)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, n]) => `  - ${file}: ${n}`);
    console.error(
      `ipc-handle ratchet: found ${count} ipcMain.handle calls, baseline is ${maxCount}.\n` +
        `Register a channel with handle(channel, parse, fn) from ${IPC_HANDLE_HOST}.\n` +
        `Files:\n${lines.join('\n')}`,
    );
    process.exit(1);
  }

  if (count < maxCount) {
    console.log(
      `ipc-handle ratchet: ${count} ipcMain.handle calls found, baseline is ${maxCount}. ` +
        `Lower "maxCount" in scripts/ipc-handle-ratchet.baseline.json to ${count} to lock in the improvement.`,
    );
  } else {
    console.log(`ipc-handle ratchet: ${count} ipcMain.handle calls found, matching baseline.`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
