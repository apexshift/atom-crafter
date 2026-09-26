#!/usr/bin/env node
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));
const SRC_PREFIX = 'src/';
const EXTENSIONS = new Set(['.ts', '.tsx']);
const IMPORT_RE = /^\s*import\s[^'"]*['"]([^'"]+)['"]/gm;

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      walk(fullPath, files);
    } else if (EXTENSIONS.has(path.extname(entry))) {
      files.push(fullPath);
    }
  }
  return files;
}

function resolveSpecifier(specifier, importerDir, rootDir) {
  if (!specifier.startsWith('.')) return null;
  const resolved = path.resolve(importerDir, specifier);
  for (const candidate of [
    resolved,
    resolved + '.ts',
    resolved + '.tsx',
    path.join(resolved, 'index.ts'),
    path.join(resolved, 'index.tsx'),
  ]) {
    try {
      statSync(candidate);
      return path.relative(rootDir, candidate);
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function buildWidgetUsage(rootDir = ROOT_DIR) {
  const srcDir = path.join(rootDir, SRC_PREFIX);
  const files = walk(srcDir);
  const usage = {};

  for (const file of files) {
    const relativePath = path.relative(rootDir, file);
    const contents = readFileSync(file, 'utf8');
    const importerDir = path.dirname(file);
    let match;
    IMPORT_RE.lastIndex = 0;
    while ((match = IMPORT_RE.exec(contents)) !== null) {
      const resolved = resolveSpecifier(match[1], importerDir, rootDir);
      if (resolved && resolved.startsWith(SRC_PREFIX)) {
        if (!usage[resolved]) usage[resolved] = { importers: [], count: 0 };
        usage[resolved].importers.push(relativePath);
        usage[resolved].count++;
      }
    }
  }

  return usage;
}

export function writeWidgetUsage(rootDir = ROOT_DIR) {
  const usage = buildWidgetUsage(rootDir);
  const outPath = path.join(rootDir, SRC_PREFIX, 'catalogue', 'widget-usage.json');
  writeFileSync(outPath, JSON.stringify(usage, null, 2));
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const outPath = writeWidgetUsage();
  console.log(`widget-usage: wrote ${outPath}`);
}
