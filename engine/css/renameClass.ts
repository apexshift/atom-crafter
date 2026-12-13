import postcss from 'postcss';
import { classPattern } from './copyClassRules.ts';

export type CssClassRename = { css: string; lines: number[] };

function lineOf(text: string, start: number, index: number): number {
  return start + (text.slice(0, index).match(/\n/g)?.length ?? 0);
}

export function renameClassInCss(css: string, from: string, to: string): CssClassRename {
  let root: postcss.Root;
  try {
    root = postcss.parse(css);
  } catch {
    return { css, lines: [] };
  }
  const lines = new Set<number>();
  const swap = (text: string, start: number): string => {
    const pattern = classPattern(from);
    const hit = pattern.exec(text);
    if (!hit) return text;
    lines.add(lineOf(text, start, hit.index));
    return text.replace(classPattern(from), `.${to}`);
  };
  root.walkRules((rule) => {
    const next = swap(rule.selector, rule.source?.start?.line ?? 1);
    if (next !== rule.selector) rule.selector = next;
  });
  root.walkAtRules('scope', (at) => {
    const next = swap(at.params, at.source?.start?.line ?? 1);
    if (next !== at.params) at.params = next;
  });
  if (lines.size === 0) return { css, lines: [] };
  return { css: root.toString(), lines: [...lines].sort((a, b) => a - b) };
}
