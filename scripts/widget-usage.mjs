#!/usr/bin/env node
// Scans src/ for static import statements and writes an inverted index of
// widget importers to src/catalogue/widget-usage.json. Run once at dev-server
// startup via the widgetUsagePlugin configureServer hook in vite.config.mjs.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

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
  // Try with and without extension
  for (const ext of ['', '.ts', '.tsx']) {
    const candidate = resolved + ext;
    try {
      statSync(candidate);
      return path.relative(rootDir, candidate);
    } catch {
      // not found
    }
  }
  return null;
}

export function buildWidgetUsage(rootDir = fileURLToPath(new URL('..', import.meta.url))) {
  const srcDir = path.join(rootDir, 'src');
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
      if (resolved && resolved.startsWith('src/')) {
        if (!usage[resolved]) usage[resolved] = { importers: [], count: 0 };
        usage[resolved].importers.push(relativePath);
        usage[resolved].count++;
      }
    }
  }

  return usage;
}

export function writeWidgetUsage(rootDir = fileURLToPath(new URL('..', import.meta.url))) {
  const usage = buildWidgetUsage(rootDir);
  const outPath = path.join(rootDir, 'src', 'catalogue', 'widget-usage.json');
  writeFileSync(outPath, JSON.stringify(usage, null, 2));
  return outPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const outPath = writeWidgetUsage(rootDir);
  console.log(`widget-usage: wrote ${outPath}`);
}
