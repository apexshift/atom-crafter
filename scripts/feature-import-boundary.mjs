#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const CODE = new Set(['.ts', '.tsx', '.js', '.jsx']);

export function featureId(spec) {
  const match = spec.match(/(?:^|\/)features\/([^/]+)\//);
  return match ? match[1] : null;
}

export function boundaryViolations(records) {
  const lines = [];
  for (const record of records) {
    if (!record.path.startsWith('electron-renderer/')) continue;
    if (record.path.startsWith('electron-renderer/features/')) continue;
    if (record.path.startsWith('electron-renderer/app/')) continue;
    const ids = new Set();
    for (const spec of record.specs) {
      const id = featureId(spec);
      if (id) ids.add(id);
    }
    if (ids.size > 1) {
      const names = [...ids].sort().join(', ');
      lines.push(
        `${record.path} imports ${ids.size} features (${names}). Only electron-renderer/app may import many features.`,
      );
    }
  }
  return lines;
}

function scriptKind(file) {
  if (file.endsWith('.tsx')) return ts.ScriptKind.TSX;
  if (file.endsWith('.jsx')) return ts.ScriptKind.JSX;
  return ts.ScriptKind.TS;
}

export function specsInSource(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
  const specs = [];
  function take(node) {
    if (node && ts.isStringLiteral(node)) specs.push(node.text);
  }
  function visit(node) {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      take(node.moduleSpecifier);
    }
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const name = ts.isPropertyAccessExpression(expr)
        ? expr.name.text
        : ts.isIdentifier(expr)
          ? expr.text
          : '';
      const dynamic = expr.kind === ts.SyntaxKind.ImportKeyword;
      const call = name === 'glob' || name === 'globSync' || name === 'mock' || name === 'doMock';
      if (dynamic || call) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteral(arg)) take(arg);
        if (arg && ts.isArrayLiteralExpression(arg)) {
          for (const el of arg.elements) take(el);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return specs;
}

function walk(dir, root, out) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const abs = path.join(dir, name);
    const rel = path.relative(root, abs).split(path.sep).join('/');
    const stat = statSync(abs);
    if (stat.isDirectory()) walk(abs, root, out);
    else if (CODE.has(path.extname(name))) out.push(rel);
  }
}

export function scanBoundary(rootDir) {
  const files = [];
  const renderer = path.join(rootDir, 'electron-renderer');
  walk(renderer, rootDir, files);
  return files.map((file) => ({
    path: file,
    specs: specsInSource(file, readFileSync(path.join(rootDir, file), 'utf8')),
  }));
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const lines = boundaryViolations(scanBoundary(rootDir));
  if (lines.length > 0) {
    console.error(lines.join('\n'));
    process.exit(1);
  }
  console.log('feature-import-boundary: only app imports many features.');
}

const cliArg = process.argv[1];
if (cliArg && import.meta.url === pathToFileURL(path.resolve(cliArg)).href) main();
