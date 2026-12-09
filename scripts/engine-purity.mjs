#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const TIMER_CALLS = new Set(['setTimeout', 'requestAnimationFrame', 'requestIdleCallback']);

const MODULE_BANS = [
  { test: (specifier) => specifier.startsWith('node:') },
  { test: (specifier) => specifier === 'electron' || specifier.startsWith('electron-main/') },
  { test: (specifier) => specifier === 'react' || specifier.startsWith('react/') },
  { test: (specifier) => specifier === 'react-dom' || specifier.startsWith('react-dom/') },
];

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function specifierText(node) {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return null;
}

function bannedModule(specifier) {
  if (specifier === null) return null;
  return MODULE_BANS.some((ban) => ban.test(specifier)) ? specifier : null;
}

function calleeName(expression) {
  if (expression.kind === ts.SyntaxKind.ImportKeyword) return 'import';
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.name)) return expression.name.text;
  return null;
}

function lineOf(source, node) {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function violationsInSource(fileName, text) {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, scriptKind(path.extname(fileName)));
  const found = [];

  function add(node, rule, detail) {
    found.push({ line: lineOf(source, node), rule, detail });
  }

  function consider(node) {
    const detail = bannedModule(specifierText(node));
    if (detail !== null) add(node, 'import', detail);
  }

  function visit(node) {
    if (ts.isImportDeclaration(node)) {
      consider(node.moduleSpecifier);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      consider(node.moduleSpecifier);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      consider(node.moduleReference.expression);
    } else if (ts.isAwaitExpression(node)) {
      add(node, 'await', 'await');
    } else if (ts.isForOfStatement(node) && node.awaitModifier) {
      add(node.awaitModifier, 'await', 'await');
    } else if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      if ((name === 'import' || name === 'require') && node.arguments.length > 0) {
        consider(node.arguments[0]);
      } else if (name !== null && TIMER_CALLS.has(name)) {
        add(node, 'timer', name);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
  return found;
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
    const stat = statSync(fullPath);
    if (stat.isDirectory()) walk(fullPath, files);
    else if (EXTENSIONS.has(path.extname(entry))) files.push(fullPath);
  }
}

export function findEngineViolations(rootDir) {
  const files = [];
  walk(path.join(rootDir, 'engine'), files);
  const violations = [];
  for (const file of files) {
    const rel = path.relative(rootDir, file).split(path.sep).join('/');
    for (const hit of violationsInSource(rel, readFileSync(file, 'utf8'))) {
      violations.push({ file: rel, ...hit });
    }
  }
  violations.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.rule.localeCompare(b.rule) ||
      a.detail.localeCompare(b.detail),
  );
  return violations;
}

function main() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const violations = findEngineViolations(rootDir);
  if (violations.length > 0) {
    const lines = violations.map((hit) => `  ${hit.file}:${hit.line} ${hit.rule} ${hit.detail}`);
    console.error(`engine purity: ${violations.length} violation${violations.length === 1 ? '' : 's'}.\n${lines.join('\n')}`);
    process.exit(1);
  }
  console.log('engine purity: engine/ is pure.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
