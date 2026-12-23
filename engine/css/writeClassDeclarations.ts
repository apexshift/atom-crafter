import postcss, { AtRule, Declaration, Rule, type Container, type Document } from 'postcss';

export type ClassDeclaration = {
  prop: string;
  value: string;
  important: boolean;
};

export function parseInlineDeclarations(style: string): ClassDeclaration[] {
  const trimmed = style.trim();
  if (!trimmed) return [];
  let root: postcss.Root;
  try {
    root = postcss.parse(`x{${trimmed}}`);
  } catch {
    return [];
  }
  const decls: ClassDeclaration[] = [];
  root.walkDecls((decl) => {
    if (!(decl instanceof Declaration)) return;
    decls.push({ prop: decl.prop, value: decl.value, important: decl.important });
  });
  return decls;
}

export function writeClassDeclarations(
  css: string,
  className: string,
  decls: readonly ClassDeclaration[],
): string {
  if (decls.length === 0) return css;
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    return css;
  }
  let target: Rule | null = null;
  root.walkRules((rule) => {
    if (target || !isBaseClassRule(rule, className)) return;
    target = rule;
  });
  if (!target) {
    target = postcss.rule({ selector: `.${className}` });
    root.append(target);
  }
  for (const decl of decls) {
    const existing = target.nodes?.find(
      (node): node is Declaration => node instanceof Declaration && node.prop === decl.prop,
    );
    if (existing) {
      existing.value = decl.value;
      existing.important = decl.important;
      continue;
    }
    target.append({ prop: decl.prop, value: decl.value, important: decl.important });
  }
  return root.toString();
}

function isBaseClassRule(rule: Rule, className: string): boolean {
  if (rule.selectors.length !== 1 || rule.selector.trim() !== `.${className}`) return false;
  for (let parent: Container | Document | undefined = rule.parent; parent; parent = parent.parent) {
    if (parent instanceof Rule) return false;
    if (parent instanceof AtRule && parent.name.toLowerCase() === 'media') return false;
  }
  return true;
}
