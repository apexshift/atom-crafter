import postcss, { AtRule, type ChildNode, type Container, type Document } from 'postcss';

const PSEUDO = String.raw`(?:::?[\w-]+(?:\([^()]*\))?)*`;

function onlyClass(names: ReadonlySet<string>): (selector: string) => boolean {
  const escaped = [...names].map((n) => n.replace(/[^\w-]/g, '\\$&'));
  const pattern = new RegExp(`^\\.(?:${escaped.join('|')})${PSEUDO}$`);
  return (selector) => pattern.test(selector.trim());
}

export function dropEmptyAtRules(from: Container | Document | undefined): void {
  for (let node = from; node instanceof AtRule && (node.nodes?.length ?? 0) === 0; ) {
    const parent: Container | Document | undefined = node.parent;
    node.remove();
    node = parent;
  }
}

export function removeClassRules(css: string, names: ReadonlySet<string>): string {
  if (names.size === 0) return css;
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    return css;
  }
  const only = onlyClass(names);
  const doomed: ChildNode[] = [];
  let changed = false;
  root.walkRules((rule) => {
    const kept = rule.selectors.filter((s) => !only(s));
    if (kept.length === rule.selectors.length) return;
    changed = true;
    if (kept.length === 0) doomed.push(rule);
    else rule.selectors = kept;
  });
  if (!changed) return css;
  for (const rule of doomed) {
    const parent = rule.parent;
    rule.remove();
    dropEmptyAtRules(parent);
  }
  return root.toString();
}
