import { namesIn } from '../../../engine/class/classAttr.ts';
import type { ClassRuleIndex, ClassRuleInfo } from '../../../engine/css/classRuleIndex.ts';
import { hasProps, type Node } from '../../../engine/page/node.ts';
import { isElementClass } from '../../../shared/elementClass.ts';

export type { ClassRuleIndex, ClassRuleInfo } from '../../../engine/css/classRuleIndex.ts';

export type StyleStripeKind = 'none' | 'element' | 'shared' | 'both' | 'inline';

export type StyleStripe = {
  kind: StyleStripeKind;
  propertyCount: number;
  breakpoints: readonly string[];
  states: readonly string[];
  sharedClasses: readonly string[];
};

export const NO_STRIPE: StyleStripe = {
  kind: 'none',
  propertyCount: 0,
  breakpoints: [],
  states: [],
  sharedClasses: [],
};

export function rowStripe(
  node: Node,
  index: ClassRuleIndex,
  live?: readonly string[],
): StyleStripe {
  if (inlineStyleOf(node) !== null) {
    return {
      kind: 'inline',
      propertyCount: 0,
      breakpoints: [],
      states: [],
      sharedClasses: [],
    };
  }
  const names = classNamesOf(node, live);
  const element = names.find((name) => isElementClass(name));
  const elementInfo = element ? index.get(element) : undefined;
  const shared = names.filter((name) => !isElementClass(name) && index.has(name));
  const sharedInfo = combine(shared.map((name) => index.get(name)));
  const hasElement = !!elementInfo && elementInfo.propertyCount > 0;
  const hasShared = !!sharedInfo && sharedInfo.propertyCount > 0;
  if (!hasElement && !hasShared) return NO_STRIPE;
  const info = hasElement ? elementInfo : sharedInfo;
  const kind: StyleStripeKind = hasElement && hasShared ? 'both' : hasElement ? 'element' : 'shared';
  return {
    kind,
    propertyCount: info?.propertyCount ?? 0,
    breakpoints: info?.breakpoints ?? [],
    states: info?.states ?? [],
    sharedClasses: shared,
  };
}

function combine(
  infos: Array<ClassRuleInfo | undefined>,
): { propertyCount: number; breakpoints: readonly string[]; states: readonly string[] } | undefined {
  const present = infos.filter((info): info is ClassRuleInfo => !!info && info.propertyCount > 0);
  if (present.length === 0) return undefined;
  const breakpoints: string[] = [];
  const states: string[] = [];
  let propertyCount = 0;
  for (const info of present) {
    propertyCount += info.propertyCount;
    for (const breakpoint of info.breakpoints) {
      if (!breakpoints.includes(breakpoint)) breakpoints.push(breakpoint);
    }
    for (const state of info.states) {
      if (!states.includes(state)) states.push(state);
    }
  }
  return { propertyCount, breakpoints, states };
}

export function stripeTooltip(stripe: StyleStripe): string {
  switch (stripe.kind) {
    case 'none':
      return '';
    case 'inline':
      return 'Inline style overrides the Style panel';
    case 'element':
      return `Element class: ${propertyClause(stripe)}`;
    case 'shared':
      return sharedClause(stripe);
    case 'both':
      return `Element class: ${propertyClause(stripe)} · ${sharedClause(stripe)}`;
    default: {
      const _exhaustive: never = stripe.kind;
      return _exhaustive;
    }
  }
}

function propertyClause(stripe: StyleStripe): string {
  const count = `${stripe.propertyCount} ${stripe.propertyCount === 1 ? 'property' : 'properties'}`;
  const extras = [...stripe.breakpoints, ...stripe.states];
  if (extras.length === 0) return count;
  return `${count} (${extras.join(', ')})`;
}

function sharedClause(stripe: StyleStripe): string {
  const names = stripe.sharedClasses.map((name) => `.${name}`).join(', ');
  if (stripe.kind === 'shared') {
    const detail = propertyClause(stripe);
    return names ? `Shared: ${names} · ${detail}` : `Shared class · ${detail}`;
  }
  return names ? `Shared: ${names}` : 'Shared class';
}

export function classNamesOf(node: Node, live: readonly string[] | undefined): string[] {
  const names: string[] = [];
  if (hasProps(node) && node.props) {
    for (const name of [...namesIn(node.props['class']), ...namesIn(node.props['class:list'])]) {
      if (!names.includes(name)) names.push(name);
    }
  }
  for (const name of live ?? []) {
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

function inlineStyleOf(node: Node): string | null {
  if (!hasProps(node) || !node.props) return null;
  const value = node.props['style'];
  if (!value) return null;
  if (value.type === 'string' || value.type === 'expr') {
    const text = value.value.trim();
    return text ? text : null;
  }
  return null;
}
