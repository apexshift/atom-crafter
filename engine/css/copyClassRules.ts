import postcss, { Rule, type Container, type Document } from 'postcss';

export type ClassRenames = ReadonlyMap<string, string>;

export function classPattern(name: string): RegExp {
  return new RegExp(`\\.${name.replace(/[^\w-]/g, '\\$&')}(?![\\w\\\\-])`, 'g');
}

function names(selector: string, name: string): boolean {
  return classPattern(name).test(selector);
}

function insideRuleNaming(rule: Rule, name: string): boolean {
  for (let p: Container | Document | undefined = rule.parent; p; p = p.parent) {
    if (p instanceof Rule && p.selectors.some((s) => names(s, name))) return true;
  }
  return false;
}

function renameIn(rule: Rule, from: string, to: string): void {
  const pattern = classPattern(from);
  rule.selectors = rule.selectors.map((s) => s.replace(pattern, `.${to}`));
}

export function copyClassRules(css: string, renames: ClassRenames): string {
  if (renames.size === 0) return css;
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    return css;
  }
  let changed = false;
  for (const [from, to] of renames) {
    const originals: Rule[] = [];
    root.walkRules((rule) => {
      if (rule.selectors.some((s) => names(s, from)) && !insideRuleNaming(rule, from)) originals.push(rule);
    });
    for (const rule of originals) {
      const copy = rule.clone();
      copy.raws.before = rule.raws.before || '\n';
      copy.selectors = rule.selectors.filter((s) => names(s, from));
      renameIn(copy, from, to);
      copy.walkRules((inner) => renameIn(inner, from, to));
      rule.after(copy);
      changed = true;
    }
  }
  return changed ? root.toString() : css;
}
