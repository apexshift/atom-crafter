#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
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

const RENDERER_SET = new Set(RENDERER_LEGAL);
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
  if (root === 'electron-main' && parts.length >= 3 && MAIN_SET.has(parts[1])) {
    return { legal: true };
  }
  if (root === 'electron-main' && parts.length === 2 && MAIN_BOUNDARY_SET.has(parts[1])) {
    return { legal: true };
  }
  const entry =
    (root === 'electron-renderer' || root === 'electron-main') && parts.length >= 2
      ? parts.length === 2
        ? rel
        : `${root}/${parts[1]}`
      : rel;
  return { legal: false, entry, advice: folderAdvice(root) };
}

function listChild(abs, rel, rootDir, files, entries) {
  const stat = statSync(abs);
  if (stat.isDirectory()) {
    entries.push(rel);
    collectFiles(abs, rootDir, files);
    return;
  }
  if (stat.isFile()) {
    entries.push(rel);
    files.push(rel);
  }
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
  const entries = [];
  for (const root of ROOTS) {
    const absRoot = path.join(rootDir, root);
    let children;
    try {
      children = readdirSync(absRoot);
    } catch (err) {
      if (err.code === 'ENOENT') continue;
      throw err;
    }
    for (const name of children) {
      if (name.startsWith('.')) continue;
      const legal = root === 'electron-renderer' ? RENDERER_SET.has(name) : MAIN_SET.has(name);
      if (legal && statSync(path.join(absRoot, name)).isDirectory()) continue;
      if (root === 'electron-main' && MAIN_BOUNDARY_SET.has(name)) continue;
      listChild(path.join(absRoot, name), `${root}/${name}`, rootDir, files, entries);
    }
  }
  files.sort();
  entries.sort();
  return { files, entries };
}

export function auditLegalPaths(report, baseline) {
  const counts = new Map();
  for (const entry of report.entries) counts.set(entry, 0);
  for (const file of report.files) {
    const place = placement(file);
    if (place.legal) continue;
    counts.set(place.entry, (counts.get(place.entry) ?? 0) + 1);
  }
  const lines = [];
  for (const entry of [...counts.keys()].sort()) {
    const count = counts.get(entry);
    const allowed = baseline.counts[entry];
    if (allowed === undefined) {
      lines.push(`legal-path: ${entry} is outside the legal directories.`);
      lines.push(placement(entry).advice);
    } else if (count > allowed) {
      lines.push(`legal-path: ${entry} has ${count} files, baseline is ${allowed}.`);
      lines.push(placement(entry).advice);
    } else if (count < allowed) {
      lines.push(
        `legal-path: ${entry} has ${count} files, baseline is ${allowed}. Lower the count to ${count}.`,
      );
    }
  }
  for (const entry of Object.keys(baseline.counts).sort()) {
    if (!counts.has(entry)) {
      lines.push(`legal-path: allowlist still contains ${entry}. Remove the entry that is gone.`);
    }
  }
  const ok = lines.length === 0;
  if (ok) {
    const fileCount = [...counts.values()].reduce((sum, count) => sum + count, 0);
    lines.push(`legal-path: ${fileCount} files, ${counts.size} allowlist entries, matching baseline.`);
  }
  return { ok, lines };
}

function readBaseline(baselinePath) {
  let data;
  try {
    data = JSON.parse(readFileSync(baselinePath, 'utf8'));
  } catch (err) {
    console.error(`legal-path: could not read ${baselinePath} (${err.message}).`);
    process.exit(1);
  }
  if (data.counts === null || typeof data.counts !== 'object' || Array.isArray(data.counts)) {
    console.error('legal-path: baseline needs counts.');
    process.exit(1);
  }
  for (const count of Object.values(data.counts)) {
    if (typeof count !== 'number') {
      console.error('legal-path: baseline needs counts.');
      process.exit(1);
    }
  }
  return data;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const baselinePath = process.argv[2] ?? fileURLToPath(new URL('./legal-path.baseline.json', import.meta.url));
  const baseline = readBaseline(baselinePath);
  const verdict = auditLegalPaths(scanLegalPathTree(rootDir), baseline);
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
