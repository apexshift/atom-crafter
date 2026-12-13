#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { calleeName, effectHookName, listScannedFiles, parseSource, relativePath } from './use-effect-ratchet.mjs';

const GENERAL_HOOK = 'useExternalSync';

const OBSERVERS = ['ResizeObserver', 'MutationObserver', 'IntersectionObserver'];
const DELAYS = ['setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback', 'delay', 'nextFrame', 'debounce', 'idle'];
const TIMEOUTS = ['setTimeout', 'delay'];
const FRAME_DELAYS = DELAYS.filter((name) => !TIMEOUTS.includes(name));
const EXTERNAL_NAMES = ['monaco', 'editor', 'xterm', 'terminal', 'term', 'contentWindow', 'postMessage'];
const STATE_HOOKS = ['useState', 'useReducer'];

const callsAny = (facts, names) => facts.calls.some((call) => names.includes(call.name));
const settersAreLocalState = (facts) => facts.setters.every((name) => facts.stateSetters.has(name));

function isDeriveStatement(node) {
  if (ts.isBlock(node)) return node.statements.every(isDeriveStatement);
  if (ts.isIfStatement(node)) {
    return isDeriveStatement(node.thenStatement) && (!node.elseStatement || isDeriveStatement(node.elseStatement));
  }
  if (ts.isExpressionStatement(node)) return isDeriveExpression(node.expression);
  return ts.isVariableStatement(node) || (ts.isReturnStatement(node) && !node.expression);
}

function unwrap(node) {
  return ts.isNonNullExpression(node) || ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;
}

function callsOnRef(call) {
  if (!ts.isPropertyAccessExpression(call.expression)) return false;
  const target = unwrap(call.expression.expression);
  return ts.isPropertyAccessExpression(target) && target.name.text === 'current';
}

function localStateSetters(source) {
  const setters = new Set();
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isArrayBindingPattern(node.name) &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      STATE_HOOKS.includes(calleeName(node.initializer.expression))
    ) {
      const setter = node.name.elements[1];
      if (setter && ts.isBindingElement(setter) && ts.isIdentifier(setter.name)) setters.add(setter.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return setters;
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
    hook: 'useSubscription',
    fits: (facts) => facts.concise,
    matches: (facts) =>
      facts.returnsValue &&
      facts.calls.some((call) => call.kept && (call.name === 'subscribe' || /^on([A-Z]|$)/.test(call.name))),
  },
  { bucket: 'dom-listener', hook: 'useDomListener', matches: (facts) => callsAny(facts, ['addEventListener']) },
  { bucket: 'observer', hook: 'useObserver', matches: (facts) => facts.constructed.some((name) => OBSERVERS.includes(name)) },
  {
    bucket: 'focus',
    hook: 'useFocusOnMount',
    fits: (facts) =>
      facts.noDeps &&
      facts.calls
        .filter((call) => call.name === 'focus' || call.name === 'select')
        .every((call) => call.onRef && !call.nested),
    matches: (facts) => facts.calls.some((call) => call.name === 'focus' || (call.name === 'select' && call.args === 0)),
  },
  {
    bucket: 'delay',
    hook: 'useDelay',
    fits: (facts) => callsAny(facts, TIMEOUTS) && !callsAny(facts, FRAME_DELAYS),
    matches: (facts) => callsAny(facts, DELAYS),
  },
  {
    bucket: 'load',
    hook: 'useLoad',
    fits: (facts) => facts.setters.length > 0 && settersAreLocalState(facts),
    matches: (facts) => facts.awaits || callsAny(facts, ['then']),
  },
  { bucket: 'external-sync', hook: GENERAL_HOOK, matches: (facts) => facts.identifiers.some((name) => EXTERNAL_NAMES.includes(name)) },
  { bucket: 'derive', hook: 'delete', fits: settersAreLocalState, matches: (facts) => facts.derives },
  { bucket: 'before-paint', hook: 'useBeforePaint', matches: (facts) => facts.hook === 'useLayoutEffect' },
];

export const BUCKETS = [...BUCKET_RULES.map((rule) => rule.bucket), 'unclassified'];


function effectFacts(hook, callback, deps, stateSetters) {
  const facts = {
    hook,
    stateSetters,
    setters: [],
    concise: false,
    noDeps: deps !== undefined && ts.isArrayLiteralExpression(deps) && deps.elements.length === 0,
    derives: false,
    calls: [],
    constructed: [],
    identifiers: [],
    awaits: false,
    returnsValue: false,
  };
  if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return facts;
  const block = ts.isBlock(callback.body);
  facts.derives = block ? isDeriveStatement(callback.body) : isDeriveExpression(callback.body);
  facts.returnsValue = !block;
  facts.concise = !block;
  function visit(node, nested) {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      if (name !== null) {
        facts.calls.push({ name, args: node.arguments.length, kept: resultIsKept(node), onRef: callsOnRef(node), nested });
      }
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) facts.constructed.push(node.expression.text);
    if (ts.isAwaitExpression(node)) facts.awaits = true;
    if (ts.isIdentifier(node)) {
      facts.identifiers.push(node.text);
      const isPropertyName = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node;
      if (!isPropertyName && /^set[A-Z]/.test(node.text)) facts.setters.push(node.text);
    }
    if (!nested && ts.isReturnStatement(node) && node.expression) facts.returnsValue = true;
    ts.forEachChild(node, (child) => visit(child, nested || ts.isFunctionLike(node)));
  }
  visit(callback.body, false);
  return facts;
}

function narrowerHook(rules, facts) {
  if (rules.length !== 1) return null;
  const [rule] = rules;
  if (rule.hook === GENERAL_HOOK || facts.constructed.some((name) => !OBSERVERS.includes(name))) return null;
  return rule.fits === undefined || rule.fits(facts) ? rule.hook : null;
}

function classify(hook, callback, deps, stateSetters) {
  const facts = effectFacts(hook, callback, deps, stateSetters);
  const rules = BUCKET_RULES.filter((rule) => rule.matches(facts));
  const bucket = rules[0]?.bucket ?? 'unclassified';
  if (hook === GENERAL_HOOK) return { bucket, suggest: narrowerHook(rules, facts) };
  return { bucket, suggest: rules[0]?.hook ?? null };
}

function scannedHookName(node) {
  if (ts.isCallExpression(node) && calleeName(node.expression) === GENERAL_HOOK) return GENERAL_HOOK;
  return effectHookName(node);
}

export function classifyEffects(rootDir, scanDirs = ['electron-renderer']) {
  const effects = [];
  for (const file of listScannedFiles(rootDir, scanDirs)) {
    const source = parseSource(file, readFileSync(file, 'utf8'));
    const stateSetters = localStateSetters(source);
    const visit = (node) => {
      const hook = scannedHookName(node);
      if (hook !== null) {
        const [callback, deps] = node.arguments;
        const { bucket, suggest } = classify(hook, callback, deps, stateSetters);
        effects.push({
          file: relativePath(rootDir, file),
          line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
          hook,
          bucket,
          suggest,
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
    console.log(`${effect.file}:${effect.line}  ${effect.hook}  ${effect.bucket}  ${effect.suggest ?? '-'}  ${effect.deps}`);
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
