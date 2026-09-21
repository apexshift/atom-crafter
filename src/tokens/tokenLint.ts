export type Problem = {
  rule: 'no-old-tokens' | 'no-raw-primitives' | 'light-coverage';
  filename: string;
  line: number;
  message: string;
};

const SEMANTIC_FILE = 'src/tokens/semantic.css';

/** Matches `var(--bg...`, `var(--text-...`, `var(--border...` (but not --border-width-*), `var(--accent...` */
const OLD_TOKEN = /var\((--(?:bg|text-|border(?!-width)|accent)[^)]*)\)/g;

/** Matches `var(--primitive-...)` */
const RAW_PRIMITIVE = /var\((--primitive-[^)]*)\)/g;

/** A `--color-*` custom property definition (outside of a media block). */
const COLOR_TOKEN_DEF = /^\s*(--color-[a-zA-Z0-9_-]+)\s*:/;

/** A `--color-*` custom property override inside a light media query. */
const COLOR_TOKEN_IN_LIGHT = /(--color-[a-zA-Z0-9_-]+)\s*:/g;

export function lintTokens(filename: string, source: string): Problem[] {
  const problems: Problem[] = [];
  const lines = source.split('\n');
  const isSemanticFile = filename === SEMANTIC_FILE || filename.endsWith('/semantic.css');

  if (!isSemanticFile) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const match of line.matchAll(OLD_TOKEN)) {
        problems.push({
          rule: 'no-old-tokens',
          filename,
          line: i + 1,
          message: `old-layer token ${match[1]} used outside src/tokens/semantic.css — replace with a semantic --color-* token`,
        });
      }
      for (const match of line.matchAll(RAW_PRIMITIVE)) {
        problems.push({
          rule: 'no-raw-primitives',
          filename,
          line: i + 1,
          message: `primitive token ${match[1]} used directly — reference it only from src/tokens/semantic.css`,
        });
      }
    }
  }

  if (isSemanticFile) {
    problems.push(...checkLightCoverage(filename, lines));
  }

  return problems;
}

function checkLightCoverage(filename: string, lines: string[]): Problem[] {
  const problems: Problem[] = [];

  const lightStart = findLightMediaStart(lines);
  const lightTokens = lightStart !== -1 ? collectTokensInBlock(lines, lightStart) : new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    if (lightStart !== -1 && i >= lightStart) break;
    const match = COLOR_TOKEN_DEF.exec(lines[i]);
    if (!match) continue;
    const token = match[1];
    if (!lightTokens.has(token)) {
      problems.push({
        rule: 'light-coverage',
        filename,
        line: i + 1,
        message: `${token} is defined but has no override in the @media (prefers-color-scheme: light) block`,
      });
    }
  }

  return problems;
}

function findLightMediaStart(lines: string[]): number {
  for (let i = 0; i < lines.length; i++) {
    if (/prefers-color-scheme\s*:\s*light/.test(lines[i])) return i;
  }
  return -1;
}

function collectTokensInBlock(lines: string[], startLine: number): Set<string> {
  const tokens = new Set<string>();
  let depth = 0;
  let started = false;

  for (let i = startLine; i < lines.length; i++) {
    const line = lines[i];
    for (const ch of line) {
      if (ch === '{') { depth++; started = true; }
      if (ch === '}') { depth--; }
    }
    for (const match of line.matchAll(COLOR_TOKEN_IN_LIGHT)) {
      tokens.add(match[1]);
    }
    if (started && depth === 0) break;
  }

  return tokens;
}
