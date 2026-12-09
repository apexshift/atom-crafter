export type Problem = {
  rule: 'no-old-tokens' | 'no-raw-primitives' | 'light-coverage' | 'no-raw-colors' | 'no-raw-scale-px' | 'widget-own-tokens';
  filename: string;
  line: number;
  message: string;
};

const SEMANTIC_FILE = 'electron-renderer/tokens/semantic.css';

/** Matches `var(--bg...`, `var(--text-...`, `var(--border...` (but not --border-width-*), `var(--accent...` */
const OLD_TOKEN = /var\((--(?:bg|text-|border(?!-width)|accent)[^)]*)\)/g;

/** Matches `var(--primitive-...)` */
const RAW_PRIMITIVE = /var\((--primitive-[^)]*)\)/g;

/** A raw hex, rgb() or rgba() colour. `url(#id)` fragment refs are not colours. */
const RAW_COLOR = /(?<!url\()#[0-9a-fA-F]{3,8}\b|\brgba?\(/g;

/** Files allowed to define raw colour primitives. */
const PRIMITIVE_FILE = 'electron-renderer/tokens/primitive.css';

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
          message: `old-layer token ${match[1]} used outside electron-renderer/tokens/semantic.css — replace with a semantic --color-* token`,
        });
      }
      for (const match of line.matchAll(RAW_PRIMITIVE)) {
        problems.push({
          rule: 'no-raw-primitives',
          filename,
          line: i + 1,
          message: `primitive token ${match[1]} used directly — reference it only from electron-renderer/tokens/semantic.css`,
        });
      }
    }
  }

  if (!(filename === PRIMITIVE_FILE || filename.endsWith('/primitive.css'))) {
    problems.push(...checkRawColors(filename, lines));
  }

  if (isSemanticFile) {
    problems.push(...checkLightCoverage(filename, lines));
  }

  return problems;
}

/** Blanks out `/* ... *\/` comments (which may span lines) so their text is never scanned. */
function stripComments(lines: string[]): string[] {
  let inComment = false;
  return lines.map((line) => {
    let out = '';
    let i = 0;
    while (i < line.length) {
      if (inComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) break;
        inComment = false;
        i = end + 2;
      } else {
        const start = line.indexOf('/*', i);
        if (start === -1) {
          out += line.slice(i);
          break;
        }
        out += line.slice(i, start);
        inComment = true;
        i = start + 2;
      }
    }
    return out;
  });
}

/** Spacing and type-size properties whose px values must come from a scale. */
const SCALE_DECL = /(?<![\w-])((?:padding|margin)(?:-[a-z-]+)?|gap|row-gap|column-gap|font-size)\s*:\s*([^;}]*)/g;

/** A px length other than 0 or a 1px hairline. */
const RAW_PX = /(?<![\w.-])(?:\d*\.\d+|\d+)px\b/g;

/** Only 0 and 1px hairlines are exempt; 0.5px and the like are not. */
function isOffScalePx(value: string): boolean {
  const n = parseFloat(value);
  return n !== 0 && n !== 1;
}

/**
 * The raw scale-px ban (#330): padding, margin, gap and font-size must use the
 * spacing and font-size scales. 0 and 1px hairlines are exempt; width, height,
 * offsets, z-index, radius and shadow are not checked. One problem per declaration.
 */
export function lintScalePx(filename: string, source: string): Problem[] {
  const problems: Problem[] = [];
  const code = stripComments(source.split('\n'));
  for (let i = 0; i < code.length; i++) {
    const trimmed = code[i].trim();
    if (trimmed.endsWith('{') || trimmed.endsWith(',')) continue;
    for (const decl of code[i].matchAll(SCALE_DECL)) {
      const bad = decl[2].match(RAW_PX)?.find(isOffScalePx);
      if (!bad) continue;
      problems.push({
        rule: 'no-raw-scale-px',
        filename,
        line: i + 1,
        message: `raw ${bad} in ${decl[1]} — use a spacing or font-size scale token`,
      });
    }
  }
  return problems;
}

/** The shared widget directory: every widget's stylesheet lives beside it here. */
const WIDGET_DIR = 'electron-renderer/ui/';

/** Any custom-property reference, including one nested in a `var()` fallback. */
const VAR_REF = /var\(\s*(--[a-zA-Z0-9_-]+)/g;

/** A custom-property declaration (`--name:`). */
const CUSTOM_PROP_DEF = /(?<![\w-])(--[a-zA-Z0-9_-]+)\s*:/g;

export function isWidgetStylesheet(filename: string): boolean {
  return filename.startsWith(WIDGET_DIR) && filename.endsWith('.css');
}

/** `ConfirmDialog.css` -> `confirm-dialog`, the prefix of that widget's component tokens. */
function widgetTokenPrefix(filename: string): string {
  const stem = filename.slice(filename.lastIndexOf('/') + 1).replace(/\.css$/, '');
  return `--${stem.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;
}

/**
 * The widget-stylesheet dials-only rule (#331): a CSS file in the shared widget
 * directory (`src/ui/`) may `var()`-reference only its own widget's component
 * tokens — custom properties named `--<widget>` or `--<widget>-*`, where the
 * widget is the file name in kebab-case (`Dropdown.css` -> `--dropdown-*`) — or
 * a custom property the file declares itself. Semantic tokens, primitives and
 * other widgets' tokens are flagged. Other files (consumer CSS, the global
 * stylesheets) are exempt; they answer to the colour and px ratchets. Widget
 * tokens are defined in `src/tokens/components/ui.css`, the single shared-widget
 * component-token group.
 */
export function lintWidgetTokens(filename: string, source: string): Problem[] {
  if (!isWidgetStylesheet(filename)) return [];
  const prefix = widgetTokenPrefix(filename);
  const code = stripComments(source.split('\n'));
  const local = new Set<string>();
  for (const line of code) for (const m of line.matchAll(CUSTOM_PROP_DEF)) local.add(m[1]);
  const problems: Problem[] = [];
  for (let i = 0; i < code.length; i++) {
    for (const m of code[i].matchAll(VAR_REF)) {
      const name = m[1];
      if (name === prefix || name.startsWith(`${prefix}-`) || local.has(name)) continue;
      problems.push({
        rule: 'widget-own-tokens',
        filename,
        line: i + 1,
        message: `${name} is not a ${prefix}-* component token — a widget stylesheet reads only its own tokens (define one in electron-renderer/tokens/components/ui.css)`,
      });
    }
  }
  return problems;
}

function checkRawColors(filename: string, lines: string[]): Problem[] {
  const problems: Problem[] = [];
  const code = stripComments(lines);
  for (let i = 0; i < code.length; i++) {
    const trimmed = code[i].trim();
    // A selector line (`#abc {`, `.a, #b,`) is not a declaration.
    if (trimmed.endsWith('{') || trimmed.endsWith(',')) continue;
    for (const match of code[i].matchAll(RAW_COLOR)) {
      problems.push({
        rule: 'no-raw-colors',
        filename,
        line: i + 1,
        message: `raw colour ${match[0]} — use a semantic --color-* token (raw values belong in electron-renderer/tokens/primitive.css)`,
      });
    }
  }
  return problems;
}

/** Marks a TSX line whose colour literal is user data, not styling. */
const USER_DATA_MARKER = 'token-lint: user-data';

/** Blanks out `//` and `/* *\/` comments, leaving string and template literals intact. */
function stripTsxComments(source: string): string[] {
  const lines = source.split('\n');
  let inBlock = false;
  let quote: string | null = null;
  return lines.map((line) => {
    let out = '';
    // A line that opens with `//` is a comment even if a stray quote (JSX text,
    // a regex) left the scanner mid-string.
    if (!inBlock && line.trimStart().startsWith('//')) { quote = null; return ''; }
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inBlock) {
        if (ch === '*' && line[i + 1] === '/') { inBlock = false; i++; }
      } else if (quote) {
        out += ch;
        if (ch === '\\') { out += line[++i] ?? ''; }
        else if (ch === quote) quote = null;
      } else if (ch === '/' && line[i + 1] === '*') {
        inBlock = true; i++;
      } else if (ch === '/' && line[i + 1] === '/') {
        break;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        out += ch;
      }
    }
    // Only template literals span lines.
    if (quote && quote !== '`') quote = null;
    return out;
  });
}

/**
 * The raw-colour ban for TSX (#329): inline style objects, editor and terminal
 * themes, icon colours. Exempt: comments, `placeholder="..."` text, and lines
 * carrying a `// token-lint: user-data` marker (e.g. the default value of a
 * colour input, which is the user's data rather than app styling).
 */
export function lintTsxColors(filename: string, source: string): Problem[] {
  const raw = source.split('\n');
  const code = stripTsxComments(source);
  const problems: Problem[] = [];
  for (let i = 0; i < code.length; i++) {
    if (raw[i].includes(USER_DATA_MARKER)) continue;
    const scanned = code[i].replace(/\bplaceholder=(?:"[^"]*"|'[^']*')/g, '');
    for (const match of scanned.matchAll(RAW_COLOR)) {
      problems.push({
        rule: 'no-raw-colors',
        filename,
        line: i + 1,
        message: `raw colour ${match[0]} — use a semantic --color-* token via var(), or mark user data with // ${USER_DATA_MARKER}`,
      });
    }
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
