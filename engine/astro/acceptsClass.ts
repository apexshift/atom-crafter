const REST_PROPS = /\.\.\.\s*\w+\s*\}\s*(?::[^=]+)?=\s*Astro\.props/;

export function componentAcceptsClass(source: string): boolean {
  if (REST_PROPS.test(source)) return true;
  for (const match of source.matchAll(/=\s*Astro\.props\b/g)) {
    const pattern = destructurePattern(source, match.index ?? 0);
    if (pattern !== null && bindsClass(pattern)) return true;
  }
  return false;
}

function destructurePattern(source: string, eqAt: number): string | null {
  const head = source.slice(0, eqAt).trimEnd();
  const close = head.lastIndexOf('}');
  if (close < 0) return null;
  const between = head.slice(close + 1).trim();
  if (between !== '' && !between.startsWith(':')) return null;
  const open = matchOpen(head, close);
  if (open < 0) return null;
  return head.slice(open + 1, close);
}

function matchOpen(source: string, close: number): number {
  let depth = 0;
  for (let i = close; i >= 0; i -= 1) {
    const ch = source.charAt(i);
    if (ch === '}') depth += 1;
    else if (ch === '{') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function bindsClass(pattern: string): boolean {
  const bare = pattern
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/`(?:\\.|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  return /(?:^|[,{])\s*class\s*(?:[,}=:]|$)/.test(bare.trim());
}
