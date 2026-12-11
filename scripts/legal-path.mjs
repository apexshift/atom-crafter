#!/usr/bin/env node
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const RENDERER_LEGAL = ['app', 'features', 'client', 'primitives', 'platform', 'framework'];

export const MAIN_CAPABILITIES = [
  'app',
  'assets',
  'content',
  'design-system',
  'documents',
  'git',
  'parse',
  'preview',
  'project',
  'properties',
  'style',
  'wp',
];

export const MAIN_BOUNDARY_FILES = [
  'README.md',
  'atomCrafter.ts',
  'ipcHandle.ts',
  'ipcParse.ts',
  'ipcRequests.ts',
  'mainRequests.ts',
  'preload.ts',
];

export const RENDERER_BOUNDARY_FILES = ['README.md'];

const RENDERER_SET = new Set(RENDERER_LEGAL);
const RENDERER_BOUNDARY_SET = new Set(RENDERER_BOUNDARY_FILES);
const MAIN_SET = new Set(MAIN_CAPABILITIES);
const MAIN_BOUNDARY_SET = new Set(MAIN_BOUNDARY_FILES);
const ROOTS = ['electron-renderer', 'electron-main'];

export function folderAdvice(root) {
  if (root === 'electron-main') {
    const names = MAIN_CAPABILITIES.map((name) => `electron-main/${name}`);
    return `Put it under ${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}.`;
  }
  const names = RENDERER_LEGAL.map((name) => `electron-renderer/${name}`);
  return `Put it under ${names.slice(0, -1).join(', ')}, or ${names[names.length - 1]}.`;
}

export function placement(filePath) {
  const rel = filePath.split(path.sep).join('/');
  const parts = rel.split('/');
  const root = parts[0];
  if ((root === 'frame' || root === 'shared' || root === 'engine') && parts.length >= 2) {
    return { legal: true };
  }
  if (root === 'electron-renderer' && parts.length >= 3 && RENDERER_SET.has(parts[1])) {
    return { legal: true };
  }
  if (root === 'electron-renderer' && parts.length === 2 && RENDERER_BOUNDARY_SET.has(parts[1])) {
    return { legal: true };
  }
  if (root === 'electron-main' && parts.length >= 3 && MAIN_SET.has(parts[1])) {
    return { legal: true };
  }
  if (root === 'electron-main' && parts.length === 2 && MAIN_BOUNDARY_SET.has(parts[1])) {
    return { legal: true };
  }
  const entry = ROOTS.includes(root) && parts.length > 2 ? `${root}/${parts[1]}` : rel;
  return { legal: false, entry, advice: folderAdvice(root) };
}

function collectFiles(dir, rootDir, files) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const abs = path.join(dir, name);
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    const stat = statSync(abs);
    if (stat.isDirectory()) collectFiles(abs, rootDir, files);
    else if (stat.isFile()) files.push(rel);
  }
}

export function scanLegalPathTree(rootDir) {
  const files = [];
  for (const root of ROOTS) {
    try {
      collectFiles(path.join(rootDir, root), rootDir, files);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  return files.sort();
}

export function auditLegalPaths(files) {
  const illegal = new Map();
  for (const file of files) {
    const place = placement(file);
    if (!place.legal) illegal.set(place.entry, place.advice);
  }
  if (illegal.size === 0) {
    return { ok: true, lines: [`legal-path: ${files.length} files, all under a legal path.`] };
  }
  const lines = [];
  for (const entry of [...illegal.keys()].sort()) {
    lines.push(`legal-path: ${entry} is outside the legal directories.`);
    lines.push(illegal.get(entry));
  }
  return { ok: false, lines };
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const verdict = auditLegalPaths(scanLegalPathTree(rootDir));
  const text = verdict.lines.join('\n');
  if (!verdict.ok) {
    console.error(text);
    process.exit(1);
  }
  console.log(text);
}

const cliArg = process.argv[1];
if (cliArg && import.meta.url === pathToFileURL(cliArg).href) {
  main();
}
