#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { calleeName, effectHookName, listScannedFiles, parseSource, relativePath } from './use-effect-ratchet.mjs';

const OBSERVERS = ['ResizeObserver', 'MutationObserver', 'IntersectionObserver'];
const DELAYS = ['setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback', 'delay', 'nextFrame', 'debounce', 'idle'];
const EXTERNAL_NAMES = ['monaco', 'editor', 'xterm', 'terminal', 'term', 'contentWindow', 'postMessage'];

const callsAny = (facts, names) => facts.calls.some((call) => names.includes(call.name));

function isDeriveStatement(node) {
  if (ts.isBlock(node)) return node.statements.every(isDeriveStatement);
  if (ts.isIfStatement(node)) {
    return isDeriveStatement(node.thenStatement) && (!node.elseStatement || isDeriveStatement(node.elseStatement));
  }
  if (ts.isExpressionStatement(node)) return isDeriveExpression(node.expression);
  return ts.isVariableStatement(node) || (ts.isReturnStatement(node) && !node.expression);
}

function isDeriveExpression(node) {
  if (ts.isCallExpression(node)) return ts.isIdentifier(node.expression) && /^set[A-Z]/.test(node.expression.text);
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(node.left) &&
    node.left.name.text === 'current'
  );
}

function resultIsKept(call) {
  const { parent } = call;
  if (ts.isVariableDeclaration(parent) || ts.isReturnStatement(parent) || ts.isArrayLiteralExpression(parent)) return true;
  return ts.isArrowFunction(parent) && ts.isPropertyAccessExpression(call.expression);
}

const BUCKET_RULES = [
  {
    bucket: 'subscription',
    matches: (facts) =>
      facts.returnsValue &&
      facts.calls.some((call) => call.kept && (call.name === 'subscribe' || /^on([A-Z]|$)/.test(call.name))),
  },
  { bucket: 'dom-listener', matches: (facts) => callsAny(facts, ['addEventListener']) },
  { bucket: 'observer', matches: (facts) => facts.constructed.some((name) => OBSERVERS.includes(name)) },
  {
    bucket: 'focus',
    matches: (facts) => facts.calls.some((call) => call.name === 'focus' || (call.name === 'select' && call.args === 0)),
  },
  { bucket: 'delay', matches: (facts) => callsAny(facts, DELAYS) },
  { bucket: 'load', matches: (facts) => facts.awaits || callsAny(facts, ['then']) },
  { bucket: 'external-sync', matches: (facts) => facts.identifiers.some((name) => EXTERNAL_NAMES.includes(name)) },
  { bucket: 'derive', matches: (facts) => facts.derives },
  { bucket: 'before-paint', matches: (facts) => facts.hook === 'useLayoutEffect' },
];

export const BUCKETS = [...BUCKET_RULES.map((rule) => rule.bucket), 'unclassified'];

function effectFacts(hook, callback) {
  const facts = { hook, derives: false, calls: [], constructed: [], identifiers: [], awaits: false, returnsValue: false };
  if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return facts;
  const block = ts.isBlock(callback.body);
  facts.derives = block ? isDeriveStatement(callback.body) : isDeriveExpression(callback.body);
  facts.returnsValue = !block;
  function visit(node, nested) {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      if (name !== null) facts.calls.push({ name, args: node.arguments.length, kept: resultIsKept(node) });
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) facts.constructed.push(node.expression.text);
    if (ts.isAwaitExpression(node)) facts.awaits = true;
    if (ts.isIdentifier(node)) facts.identifiers.push(node.text);
    if (!nested && ts.isReturnStatement(node) && node.expression) facts.returnsValue = true;
    ts.forEachChild(node, (child) => visit(child, nested || ts.isFunctionLike(node)));
  }
  visit(callback.body, false);
  return facts;
}

function classify(hook, callback) {
  const facts = effectFacts(hook, callback);
  return BUCKET_RULES.find((rule) => rule.matches(facts))?.bucket ?? 'unclassified';
}

export function classifyEffects(rootDir, scanDirs = ['electron-renderer']) {
  const effects = [];
  for (const file of listScannedFiles(rootDir, scanDirs)) {
    const source = parseSource(file, readFileSync(file, 'utf8'));
    const visit = (node) => {
      const hook = effectHookName(node);
      if (hook !== null) {
        const [callback, deps] = node.arguments;
        effects.push({
          file: relativePath(rootDir, file),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          hook,
          bucket: classify(hook, callback),
          deps: deps ? deps.getText(source).replace(/\s+/g, ' ') : 'none',
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return effects.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

function main() {
  const effects = classifyEffects(fileURLToPath(new URL('..', import.meta.url)));
  for (const effect of effects) {
    console.log(`${effect.file}:${effect.line}  ${effect.hook}  ${effect.bucket}  ${effect.deps}`);
  }
  console.log('');
  for (const bucket of BUCKETS) {
    console.log(`${bucket}: ${effects.filter((effect) => effect.bucket === bucket).length}`);
  }
  console.log(`total: ${effects.length}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
