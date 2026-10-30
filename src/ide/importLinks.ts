// consumer: IDE Monaco import links (#591 follow-up) — Cmd+click an import to open it.
// Pure: which import specifiers a buffer has, and which files one could mean.
// Monaco glue (link provider + opener) lives in MonacoEditor.tsx; resolving
// against disk happens on click, by trying candidates in order.

export type ImportSpecifier = {
  specifier: string;
  /** Offsets into the source, covering the specifier inside its quotes. */
  start: number;
  end: number;
};

// `from '…'`, `import '…'`, `import('…')` — the quote must follow directly.
const IMPORT_RE = /(?:\bfrom|\bimport)\s*\(?\s*(['"])([^'"\n]+)\1/g;

/** Relative (`./`, `../`) or root-relative (`/src/…`); not bare packages or aliases. */
function isResolvable(specifier: string): boolean {
  return /^\.{1,2}\//.test(specifier) || /^\/(?!\/)/.test(specifier);
}

export function findImportSpecifiers(source: string): ImportSpecifier[] {
  const out: ImportSpecifier[] = [];
  for (const m of source.matchAll(IMPORT_RE)) {
    const quote = m[1];
    const specifier = m[2];
    if (quote === undefined || specifier === undefined || !isResolvable(specifier)) continue;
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
): string[] {
  const base = specifier.startsWith('/') ? projectRoot : dirname(fromPath);
  const target = normalise(`${base}/${specifier}`);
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
