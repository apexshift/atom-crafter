// consumer: IDE Monaco import links (#591 follow-up) — Cmd+click an import to open it.
// Pure: which import specifiers a buffer has, and which files one could mean —
// relative, root-relative, or a tsconfig `paths` alias (`@/components/…`).
// Monaco glue lives in importLinkProvider.ts; resolving against disk happens
// on click, by trying candidates in order.

export type ImportSpecifier = {
  specifier: string;
  /** Offsets into the source, covering the specifier inside its quotes. */
  start: number;
  end: number;
};

// `from '…'`, `import '…'`, `import('…')` — the quote must follow directly.
const IMPORT_RE = /(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"\n]+)\1/g;

/** tsconfig `compilerOptions.paths`, with targets relative to `baseDir`. */
export type ImportAliases = {
  /** Project-relative directory alias targets resolve from ('' = project root). */
  baseDir: string;
  paths: Record<string, string[]>;
};

/** Blank out comments and trailing commas so JSON.parse can read tsconfig's JSONC. */
function stripJsonc(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      // Copy the whole string, escapes included — `//` in a URL is not a comment.
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else {
      out += c;
    }
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Aliases from a project's tsconfig.json (JSONC), or null when it declares none. */
export function parseTsconfigAliases(text: string): ImportAliases | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonc(text));
  } catch {
    return null;
  }
  const options = isRecord(parsed) ? parsed.compilerOptions : undefined;
  if (!isRecord(options) || !isRecord(options.paths)) return null;
  const paths: Record<string, string[]> = {};
  for (const [pattern, targets] of Object.entries(options.paths)) {
    if (!Array.isArray(targets)) continue;
    const strings = targets.filter((t): t is string => typeof t === 'string');
    if (strings.length) paths[pattern] = strings;
  }
  if (Object.keys(paths).length === 0) return null;
  const baseUrl = typeof options.baseUrl === 'string' ? options.baseUrl : '.';
  return { baseDir: normalise(baseUrl).slice(1), paths };
}

/** The alias targets (project-relative) a specifier maps to, or null when no alias matches. */
function aliasTargets(specifier: string, aliases: ImportAliases): string[] | null {
  // TypeScript picks the matching pattern with the longest prefix.
  const byPrefix = Object.entries(aliases.paths).sort(
    ([a], [b]) => (b.split('*')[0] ?? '').length - (a.split('*')[0] ?? '').length,
  );
  for (const [pattern, targets] of byPrefix) {
    const star = pattern.indexOf('*');
    let rest: string | null = null;
    if (star < 0) {
      if (specifier === pattern) rest = '';
    } else {
      const prefix = pattern.slice(0, star);
      const suffix = pattern.slice(star + 1);
      if (specifier.startsWith(prefix) && specifier.endsWith(suffix) && specifier.length >= prefix.length + suffix.length) {
        rest = specifier.slice(prefix.length, specifier.length - suffix.length);
      }
    }
    if (rest === null) continue;
    const captured = rest;
    return targets.map((t) => `${aliases.baseDir}/${t.replace('*', captured)}`);
  }
  return null;
}

/** Relative (`./`, `../`), root-relative (`/src/…`), or a declared alias; not bare packages. */
export function isResolvableSpecifier(specifier: string, aliases?: ImportAliases | null): boolean {
  if (/^\.{1,2}\//.test(specifier) || /^\/(?!\/)/.test(specifier)) return true;
  return aliases ? aliasTargets(specifier, aliases) !== null : false;
}

export function findImportSpecifiers(
  source: string,
  aliases?: ImportAliases | null,
): ImportSpecifier[] {
  const out: ImportSpecifier[] = [];
  for (const m of source.matchAll(IMPORT_RE)) {
    const quote = m[1];
    const specifier = m[2];
    if (quote === undefined || specifier === undefined) continue;
    if (!isResolvableSpecifier(specifier, aliases)) continue;
    const start = (m.index ?? 0) + m[0].length - specifier.length - quote.length;
    out.push({ specifier, start, end: start + specifier.length });
  }
  return out;
}

const SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.astro', '.json', '.css'];
/** TS ESM imports name the emitted `.js`; the file on disk may be TypeScript. */
const JS_TO_TS = ['.ts', '.tsx'];

function normalise(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
}

function dirname(path: string): string {
  return path.slice(0, path.lastIndexOf('/')) || '/';
}

/** Absolute candidate paths for `specifier` imported from `fromPath`, most likely first. */
export function importCandidates(
  fromPath: string,
  specifier: string,
  projectRoot: string,
  aliases?: ImportAliases | null,
): string[] {
  const aliased = aliases && !/^[./]/.test(specifier) ? aliasTargets(specifier, aliases) : null;
  if (aliased) {
    return aliased.flatMap((t) => expandTarget(normalise(`${projectRoot}/${t}`)));
  }
  const base = specifier.startsWith('/') ? projectRoot : dirname(fromPath);
  return expandTarget(normalise(`${base}/${specifier}`));
}

/** One resolved path → the files it could mean (extension, .js→.ts, index files). */
function expandTarget(target: string): string[] {
  const ext = /\.[a-z0-9]+$/i.exec(target.slice(target.lastIndexOf('/')))?.[0] ?? '';

  if (ext === '.js') {
    const stem = target.slice(0, -ext.length);
    return [target, ...JS_TO_TS.map((e) => stem + e)];
  }
  if (ext) return [target];
  return [
    ...SOURCE_EXTS.map((e) => target + e),
    ...SOURCE_EXTS.map((e) => `${target}/index${e}`),
  ];
}
