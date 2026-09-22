// Exported array-of-object constants in .ts/.js files, read and written as CMS
// collections — `export const WORK_ITEMS = [{ title: "…" }, …]` edits like a
// JSON collection does.
//
// This is a tolerant literal parser, not a JS engine. Evaluating the file would
// mean running the project's own code (and resolving its imports) just to read
// data, and would still leave nothing to write back through. So only plain
// literals are recognised; anything computed — a function call, a spread, an
// identifier reference — makes that collection read-only rather than silently
// rewriting it into something else.
//
// Only the array's own span is replaced on write, so everything around it —
// imports, comments above the export, other constants — is untouched.

const ID_KEY = /^[A-Za-z_$][\w$]*$/;

/**
 * How a value that isn't a literal travels through the CMS: `{ __expr: "…" }`
 * holding the declaration's own source. The editor shows it in a code field
 * and writes it back verbatim, so `const year = new Date().getFullYear()`
 * stays computed instead of being flattened into whatever it evaluated to
 * once. The key is exported so the renderer can recognise one.
 */
export const EXPR = '__expr' as const;

export type ExprValue = { [EXPR]: string };

export type LiteralValue =
  | null
  | boolean
  | number
  | string
  | LiteralValue[]
  | { [key: string]: LiteralValue }
  | ExprValue;

export function isExpr(v: unknown): v is ExprValue {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    typeof Reflect.get(v, EXPR) === 'string'
  );
}

/**
 * Past the quoted run starting at `i`. A scanner, not a parser: it only needs
 * the end, so a template's `${…}` is stepped over rather than understood.
 */
function skipQuoted(src: string, i: number): number {
  const q = src[i];
  i += 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (q === '`' && ch === '$' && src[i + 1] === '{') {
      let depth = 1;
      i += 2;
      while (i < src.length && depth > 0) {
        const c = src[i];
        if (c === '"' || c === "'" || c === '`') {
          i = skipQuoted(src, i);
          continue;
        }
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        i += 1;
      }
      continue;
    }
    if (ch === q) return i + 1;
    i += 1;
  }
  return i;
}

// What can only be the start of the next statement, never a continuation of
// this one — so an expression written across lines without semicolons still
// ends where it should.
const NEXT_STATEMENT = /^(?:(?:export|import|const|let|var|function|class|return|if|for|while|switch|try)\b|\}|---)/;

/**
 * End of the expression starting at `i`: its `;`, or the line break that ends
 * it when the file doesn't use semicolons.
 */
function scanStatement(src: string, i: number): number {
  let depth = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === undefined) break;
    if (ch === '"' || ch === "'" || ch === '`') {
      i = skipQuoted(src, i);
      continue;
    }
    if (src.startsWith('//', i)) {
      const nl = src.indexOf('\n', i);
      i = nl === -1 ? src.length : nl;
      continue;
    }
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if ('([{'.includes(ch)) depth += 1;
    else if (')]}'.includes(ch)) {
      depth -= 1;
      if (depth < 0) return i;
    } else if (ch === ';' && depth === 0) {
      return i;
    } else if (ch === '\n' && depth === 0) {
      const next = skipTrivia(src, i);
      if (next >= src.length || NEXT_STATEMENT.test(src.slice(next, next + 10))) return i;
    }
    i += 1;
  }
  return i;
}

function skipTrivia(src: string, i: number): number {
  for (;;) {
    while (i < src.length) {
      const ch = src[i];
      if (ch === undefined || !/\s/.test(ch)) break;
      i += 1;
    }
    if (src.startsWith('//', i)) {
      const nl = src.indexOf('\n', i);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    return i;
  }
}

class Unsupported extends Error {}

interface ParseResult {
  value: LiteralValue;
  next: number;
}

function parseString(src: string, i: number): ParseResult {
  const quote = src[i];
  let out = '';
  i += 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === undefined) break;
    if (ch === '\\') {
      const next = src[i + 1];
      const simple: Record<string, string> = {
        n: '\n',
        t: '\t',
        r: '\r',
        b: '\b',
        f: '\f',
        v: '\v',
        '0': '\0',
      };
      if (next === 'u') {
        // \uXXXX and \u{XXXXX}
        if (src[i + 2] === '{') {
          const close = src.indexOf('}', i + 3);
          out += String.fromCodePoint(parseInt(src.slice(i + 3, close), 16));
          i = close + 1;
        } else {
          out += String.fromCharCode(parseInt(src.slice(i + 2, i + 6), 16));
          i += 6;
        }
        continue;
      }
      if (typeof next === 'string' && Object.prototype.hasOwnProperty.call(simple, next)) {
        const escaped = simple[next];
        out += escaped !== undefined ? escaped : next;
      } else {
        out += next ?? '';
      }
      i += 2;
      continue;
    }
    if (ch === quote) return { value: out, next: i + 1 };
    // A template literal with a substitution isn't a constant — bail rather
    // than freezing whatever it happens to evaluate to right now.
    if (quote === '`' && ch === '$' && src[i + 1] === '{') throw new Unsupported('template expression');
    out += ch;
    i += 1;
  }
  throw new Unsupported('unterminated string');
}

function parseValue(src: string, i: number): ParseResult {
  i = skipTrivia(src, i);
  const ch = src[i];
  if (ch === '"' || ch === "'" || ch === '`') return parseString(src, i);
  if (ch === '[') {
    const arr: LiteralValue[] = [];
    i = skipTrivia(src, i + 1);
    while (src[i] !== ']') {
      if (i >= src.length) throw new Unsupported('unterminated array');
      const v = parseValue(src, i);
      arr.push(v.value);
      i = skipTrivia(src, v.next);
      if (src[i] === ',') i = skipTrivia(src, i + 1);
    }
    return { value: arr, next: i + 1 };
  }
  if (ch === '{') {
    const obj: { [key: string]: LiteralValue } = {};
    i = skipTrivia(src, i + 1);
    while (src[i] !== '}') {
      if (i >= src.length) throw new Unsupported('unterminated object');
      if (src.startsWith('...', i)) throw new Unsupported('spread');
      let key: string;
      if (src[i] === '"' || src[i] === "'") {
        const k = parseString(src, i);
        key = String(k.value);
        i = skipTrivia(src, k.next);
      } else {
        const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
        if (!m) throw new Unsupported('computed or unusual key');
        key = m[0];
        i = skipTrivia(src, i + m[0].length);
      }
      if (src[i] !== ':') throw new Unsupported('shorthand or method');
      const v = parseValue(src, i + 1);
      obj[key] = v.value;
      i = skipTrivia(src, v.next);
      if (src[i] === ',') i = skipTrivia(src, i + 1);
    }
    return { value: obj, next: i + 1 };
  }
  const word = /^(true|false|null|undefined)\b/.exec(src.slice(i));
  if (word) {
    const token = word[1];
    const literals: Record<string, LiteralValue> = {
      true: true,
      false: false,
      null: null,
      undefined: null,
    };
    const v = token !== undefined ? literals[token] : undefined;
    return { value: v === undefined ? null : v, next: i + word[0].length };
  }
  const num = /^-?(?:0[xX][\da-fA-F]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?|\.\d+)/.exec(src.slice(i));
  if (num) return { value: Number(num[0].replace(/_/g, '')), next: i + num[0].length };
  throw new Unsupported('not a literal');
}

/**
 * Options both scanners take:
 *   requireExport — only `export const` counts. A page's frontmatter has no
 *     exports, so scanning one passes false.
 *   allowPlainLists — a list of strings or numbers counts as a collection too.
 *     In a data file that's a constant, not content; in a page's frontmatter
 *     (`const rotatingWords = ["found.", …]`) it's exactly what's being edited.
 */
export interface CollectionScanOpts {
  requireExport?: boolean;
  allowPlainLists?: boolean;
}

const declRe = (requireExport: boolean, tail: string): RegExp =>
  new RegExp(
    `${requireExport ? 'export\\s+' : '(?:^|[\\n;{])[ \\t]*(?:export\\s+)?'}const\\s+([A-Za-z_$][\\w$]*)\\s*(?::[^=]+)?=\\s*${tail}`,
    'g'
  );

export interface CollectionHit {
  name: string;
  data: LiteralValue[] | null;
  start: number;
  end: number;
  reason?: string;
}

/**
 * Every `export const NAME = [ … ]` whose array holds object literals.
 * Returns {name, data, start, end} where start/end bound the array text.
 * A collection whose contents aren't plain literals is returned with
 * `data: null` and a `reason`, so the UI can show it as read-only.
 */
export function findCollections(source: string, opts: CollectionScanOpts = {}): CollectionHit[] {
  const requireExport = opts.requireExport ?? true;
  const allowPlainLists = opts.allowPlainLists ?? false;
  const out: CollectionHit[] = [];
  // `export const NAME` with an optional type annotation, then `= [`.
  const re = declRe(requireExport, '\\[');
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const name = m[1];
    if (name === undefined) continue;
    const start = m.index + m[0].length - 1; // at the '['
    let parsed: ParseResult;
    try {
      parsed = parseValue(source, start);
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      out.push({ name, data: null, start, end: start, reason });
      continue;
    }
    const value = parsed.value;
    if (!Array.isArray(value)) continue;
    // A collection is a list of records; an array of bare strings is a
    // constant in a data file, but it is content in a page.
    const isRecords =
      value.length > 0 &&
      value.every((v) => v && typeof v === 'object' && !Array.isArray(v));
    const isPlainList =
      allowPlainLists && value.every((v) => v === null || typeof v !== 'object');
    if (!isRecords && !isPlainList) continue;
    out.push({ name, data: value, start, end: parsed.next });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Serializing
// ---------------------------------------------------------------------------

// WIDTH matches Prettier's default so re-saving a formatted file is a no-op;
// +1 leaves room for the trailing comma the caller adds.
const WIDTH = 80;

const quote = (s: unknown): string =>
  `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;

function literal(value: unknown, indent: string, pad: string): string {
  // A value the CMS is carrying as source rather than data — a computed const
  // (`new Date().getFullYear() - FOUNDED`) round-trips as the text it is.
  if (isExpr(value)) return value[EXPR];
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'null';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'string') return quote(value);
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const inner = pad + indent;
    return `[\n${value.map((v) => inner + literal(v, indent, inner)).join(',\n')},\n${pad}]`;
  }
  if (!value || typeof value !== 'object') return 'null';
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  if (!entries.length) return '{}';
  const pair = ([k, v]: [string, unknown]): string =>
    `${ID_KEY.test(k) ? k : quote(k)}: ${literal(v, indent, pad + indent)}`;
  // Keep short records on one line — that's how these files are written by
  // hand, and expanding every one would churn the whole file on first save.
  const oneLine = `{ ${entries.map(pair).join(', ')} }`;
  if (pad.length + oneLine.length + 1 <= WIDTH && !oneLine.includes('\n')) return oneLine;
  const inner = pad + indent;
  return `{\n${entries
    .map(([k, v]) => {
      const key = ID_KEY.test(k) ? k : quote(k);
      const val = literal(v, indent, inner);
      // A value that can't fit beside its key drops to the next line, the way
      // Prettier breaks a long string — otherwise every long quote re-flows.
      if (!val.includes('\n') && inner.length + key.length + 2 + val.length + 1 > WIDTH) {
        return `${inner}${key}:\n${inner}${indent}${val}`;
      }
      return `${inner}${key}: ${val}`;
    })
    .join(',\n')},\n${pad}}`;
}

/** The array literal text for `data`, indented to sit at column 0 of a statement. */
export function serializeCollection(data: unknown[], indent = '  '): string {
  if (!data.length) return '[]';
  return `[\n${data.map((row) => indent + literal(row, indent, indent)).join(',\n')},\n]`;
}

/** Replace one collection's array in `source`, leaving everything else alone. */
export function replaceCollection(
  source: string,
  name: string,
  data: unknown[],
  opts?: CollectionScanOpts
): string | null {
  const found = findCollections(source, opts).find((c) => c.name === name);
  if (!found || found.data === null) return null;
  const indentMatch = /\n([ \t]+)\S/.exec(source);
  const indentGroup = indentMatch?.[1];
  const indent = indentGroup
    ? indentGroup[0] === '\t'
      ? '\t'
      : ' '.repeat(indentGroup.length)
    : '  ';
  return source.slice(0, found.start) + serializeCollection(data, indent) + source.slice(found.end);
}

// ---------------------------------------------------------------------------
// Single values
// ---------------------------------------------------------------------------

/** The address suffix for a file's non-repeating exports. Not a valid
 *  identifier, so it can never collide with a real export name. */
export const GENERAL = '*general';

export interface ScalarExport {
  name: string;
  value: LiteralValue;
  start: number;
  end: number;
  code?: boolean;
}

/**
 * Every `export const NAME = <literal>` whose value is a single value rather
 * than a list of records — site name, url, a count. These have no rows to
 * repeat, so the CMS shows them together as one "General" record.
 */
export function findScalarExports(source: string, opts: CollectionScanOpts = {}): ScalarExport[] {
  const out: ScalarExport[] = [];
  const re = declRe(opts.requireExport !== false, '');
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const name = m[1];
    if (name === undefined) continue;
    const start = m.index + m[0].length;
    let parsed: ParseResult;
    try {
      parsed = parseValue(source, start);
    } catch {
      // Computed — carried as its own source so it can still be seen and
      // edited, rather than being invisible.
      const end = scanStatement(source, start);
      const text = source.slice(start, end).trim();
      if (text) out.push({ name, value: { [EXPR]: text }, start, end: start + text.length, code: true });
      continue;
    }
    const v = parsed.value;
    // An array is a collection of its own; an object rides along here as a
    // group of fields.
    if (Array.isArray(v)) continue;
    out.push({ name, value: v, start, end: parsed.next });
  }
  return out;
}

/** A file's single values as one record, or null when it has none. */
export function readGeneral(
  source: string,
  opts?: CollectionScanOpts
): { [key: string]: LiteralValue } | null {
  const found = findScalarExports(source, opts);
  if (!found.length) return null;
  const out: { [key: string]: LiteralValue } = {};
  for (const f of found) out[f.name] = f.value;
  return out;
}

/**
 * Write changed single values back. Only the values that actually differ are
 * rewritten, and each is replaced in place — so an untouched export keeps its
 * exact formatting, including a string the file wrapped onto its own line.
 */
export function writeGeneral(
  source: string,
  data: { [key: string]: unknown },
  opts?: CollectionScanOpts
): string {
  const found = findScalarExports(source, opts).filter((f) =>
    Object.prototype.hasOwnProperty.call(data, f.name)
  );
  let out = source;
  // Back to front, so each replacement can't shift the spans still to come.
  for (const f of [...found].reverse()) {
    const next = data[f.name];
    // Unchanged values keep their exact source text — compare by shape, since
    // an object or an expression is never identical by reference.
    if (isExpr(f.value) || isExpr(next)) {
      if (isExpr(next) && isExpr(f.value) && next[EXPR] === f.value[EXPR]) continue;
    } else if (next === f.value || JSON.stringify(next) === JSON.stringify(f.value)) {
      continue;
    }
    // Only the value itself is replaced. The span starts after whatever
    // whitespace the file used, so a string the file had wrapped onto its own
    // line stays wrapped, and one written inline stays inline.
    out = out.slice(0, f.start) + literal(next, '  ', '') + out.slice(f.end);
  }
  return out;
}
