import postcss from 'postcss';
import type { ChildNode, Rule } from 'postcss';

export interface CommentEntry {
  kind: 'comment';
  text: string;
  textStart: number;
  textEnd: number;
}

export interface VarEntry {
  kind: 'var';
  name: string;
  value: string;
  important: boolean;
  valueStart: number;
  valueEnd: number;
  line: number;
  selector?: string;
}

export type RuleEntry = CommentEntry | VarEntry;

export interface RuleModel {
  selector: string;
  selectors: string[];
  context: string[];
  line: number;
  entries: RuleEntry[];
}

export function leadingWs(text: string): string {
  return text.match(/^\s*/)?.[0] ?? '';
}

export function readDeclarations(text: string): RuleModel[] {
  const root = postcss.parse(text);
  const rules: RuleModel[] = [];

  const contextOf = (node: ChildNode | Rule): string[] => {
    const parts: string[] = [];
    let parent: unknown = node.parent;
    while (parent && typeof parent === 'object') {
      const type = Reflect.get(parent, 'type');
      if (type === 'root' || type === 'document') break;
      if (type === 'atrule') {
        const name = Reflect.get(parent, 'name');
        const params = Reflect.get(parent, 'params');
        parts.unshift(`@${String(name ?? '')} ${String(params ?? '')}`.trim());
      } else if (type === 'rule') {
        const selector = Reflect.get(parent, 'selector');
        parts.unshift(String(selector ?? ''));
      }
      parent = Reflect.get(parent, 'parent');
    }
    return parts;
  };

  root.walkRules((rule: Rule) => {
    const entries: RuleEntry[] = [];
    for (const node of rule.nodes || []) {
      if (node.type === 'comment') {
        const open = node.source?.start?.offset ?? 0;
        const leftRaw = node.raws.left;
        const textStart = open + 2 + (typeof leftRaw === 'string' ? leftRaw.length : 0);
        entries.push({
          kind: 'comment',
          text: node.text.trim(),
          textStart,
          textEnd: textStart + node.text.length,
        });
        continue;
      }
      if (node.type !== 'decl' || !node.prop.startsWith('--')) continue;
      const start = node.source?.start?.offset ?? 0;
      const end = node.source?.end?.offset ?? start;
      const declText = text.slice(start, end + 1);
      const colon = declText.indexOf(':', node.prop.length);
      const leading = leadingWs(declText.slice(colon + 1)).length;
      const valueStart = start + colon + 1 + leading;
      let valueEnd = start + declText.replace(/[\s;]+$/, '').length;
      if (valueEnd <= valueStart) valueEnd = valueStart + node.value.length;
      entries.push({
        kind: 'var',
        name: node.prop,
        value: text.slice(valueStart, valueEnd),
        important: !!node.important,
        valueStart,
        valueEnd,
        line: node.source?.start?.line ?? 0,
      });
    }
    if (!entries.some((e) => e.kind === 'var')) return;
    rules.push({
      selector: rule.selector,
      selectors: rule.selectors,
      context: contextOf(rule),
      line: rule.source?.start?.line ?? 0,
      entries,
    });
  });

  return rules;
}
