import postcss, { AtRule, Declaration, Rule, type Container, type Document, type Node as CssNode } from 'postcss';

export type ClassRuleInfo = {
  propertyCount: number;
  breakpoints: readonly string[];
  states: readonly string[];
};

export type ClassRuleIndex = ReadonlyMap<string, ClassRuleInfo>;

const CLASS_NAME = /\.([A-Za-z_][\w-]*)/g;
const STATE = /:(hover|focus|active)(?![\w-])/g;
const PAUSED = /atomcrafter-paused:\s*([^\s)]+)/;

type MutableInfo = {
  propertyCount: number;
  breakpoints: string[];
  states: string[];
};

export function classRuleIndexFromCss(css: string): Map<string, ClassRuleInfo> {
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    return new Map();
  }
  const out = new Map<string, MutableInfo>();
  root.walkDecls((decl) => {
    if (!(decl instanceof Declaration)) return;
    const rule = enclosingRule(decl);
    if (!rule) return;
    const names = classNamesOn(rule);
    if (names.length === 0) return;
    const states = statesOn(rule);
    const breakpoint = mediaLabelOf(rule);
    for (const name of names) {
      const info = out.get(name) ?? { propertyCount: 0, breakpoints: [], states: [] };
      info.propertyCount += 1;
      if (breakpoint) addUnique(info.breakpoints, breakpoint);
      for (const state of states) addUnique(info.states, state);
      out.set(name, info);
    }
  });
  return out;
}

export function mergeClassRuleIndexes(parts: readonly ClassRuleIndex[]): Map<string, ClassRuleInfo> {
  const out = new Map<string, MutableInfo>();
  for (const part of parts) {
    for (const [name, info] of part) {
      const have = out.get(name) ?? { propertyCount: 0, breakpoints: [], states: [] };
      have.propertyCount += info.propertyCount;
      for (const breakpoint of info.breakpoints) addUnique(have.breakpoints, breakpoint);
      for (const state of info.states) addUnique(have.states, state);
      out.set(name, have);
    }
  }
  return out;
}

function enclosingRule(node: CssNode): Rule | null {
  for (let parent: Container | Document | CssNode | undefined = node.parent; parent; parent = parent.parent) {
    if (parent instanceof Rule) return parent;
  }
  return null;
}

function classNamesOn(rule: Rule): string[] {
  const names: string[] = [];
  for (let current: Container | Document | undefined = rule; current; current = current.parent) {
    if (!(current instanceof Rule)) continue;
    for (const selector of current.selectors) {
      CLASS_NAME.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = CLASS_NAME.exec(selector))) {
        if (match[1]) addUnique(names, match[1]);
      }
    }
  }
  return names;
}

function statesOn(rule: Rule): string[] {
  const states: string[] = [];
  for (const selector of rule.selectors) {
    STATE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = STATE.exec(selector))) {
      if (match[1]) addUnique(states, `:${match[1]}`);
    }
  }
  return states;
}

function mediaLabelOf(rule: Rule): string | null {
  for (let parent: Container | Document | undefined = rule.parent; parent; parent = parent.parent) {
    if (!(parent instanceof AtRule) || parent.name.toLowerCase() !== 'media') continue;
    const paused = PAUSED.exec(parent.params);
    if (paused?.[1]) return paused[1];
    const params = parent.params.trim();
    return params || null;
  }
  return null;
}

function addUnique(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}
