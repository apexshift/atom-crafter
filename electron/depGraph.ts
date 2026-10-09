// Static module-import graph for src/ and electron/.
//
// Walks the two trees, extracts ES import declarations with a regex (not an
// AST — the goal is a layout aid, not a linter), resolves relative specifiers,
// and flags edges that cross layer boundaries.
//
// Layer rules (from CONTEXT.md, src/ui/README.md):
//   electron/ → src/*   : violation (main process importing renderer code)
//   shared/   → src/*   : violation (shared importing renderer-only code)
//   src/ui/   → src/panels/ or src/App.tsx : violation (ui must not depend on panels)

import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = path.join(__dirname, '..');

export type DepGraphEdge = { from: string; to: string; violation: boolean };
export type DepGraphResult = { nodes: string[]; edges: DepGraphEdge[] };

// All TS/TSX/JS/JSX source files under a directory (not node_modules, not dist).
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== 'dist') walk(full);
      } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out;
}

// Extract static import specifiers from source text via regex.
const IMPORT_RE =
  /(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;

function extractImports(src: string): string[] {
  const specs: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = IMPORT_RE.exec(src)) !== null) {
    // eslint-disable-next-line local/no-unvalidated-assertion
    specs.push(m[1]!);
  }
  return specs;
}

// Attempt to resolve a specifier to an absolute path. Returns null for
// bare/external specifiers (node_modules, virtual:, etc.).
function resolveSpec(fromFile: string, spec: string): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return null; // external
  const fromDir = path.dirname(fromFile);
  // Strip a trailing file extension so we can try adding one.
  const base = path.resolve(fromDir, spec);
  const candidates = [
    base,
    base + '.ts',
    base + '.tsx',
    base + '.js',
    base + '.jsx',
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

type Layer =
  | 'electron'
  | 'shared'
  | 'src/ui'
  | 'src/panels'
  | 'src/style-panel'
  | 'src/ipc'
  | 'src/shortcuts'
  | 'src/catalogue'
  | 'src/registry-browser'
  | 'src/dep-graph'
  | 'src'
  | 'other';

function layerOf(rel: string): Layer {
  if (rel.startsWith('electron/')) return 'electron';
  if (rel.startsWith('shared/')) return 'shared';
  if (rel.startsWith('src/ui/')) return 'src/ui';
  if (rel.startsWith('src/panels/')) return 'src/panels';
  if (rel.startsWith('src/style-panel/')) return 'src/style-panel';
  if (rel.startsWith('src/ipc/')) return 'src/ipc';
  if (rel.startsWith('src/shortcuts/')) return 'src/shortcuts';
  if (rel.startsWith('src/catalogue/')) return 'src/catalogue';
  if (rel.startsWith('src/registry-browser/')) return 'src/registry-browser';
  if (rel.startsWith('src/dep-graph/')) return 'src/dep-graph';
  if (rel.startsWith('src/')) return 'src';
  return 'other';
}

function isViolation(fromRel: string, toRel: string): boolean {
  const from = layerOf(fromRel);
  const to = layerOf(toRel);
  const toIsSrc =
    to === 'src' ||
    to === 'src/ui' ||
    to === 'src/panels' ||
    to === 'src/style-panel' ||
    to === 'src/ipc' ||
    to === 'src/shortcuts' ||
    to === 'src/catalogue' ||
    to === 'src/registry-browser' ||
    to === 'src/dep-graph';
  // electron/ must not import renderer src/
  if (from === 'electron' && toIsSrc) return true;
  // shared/ must not import renderer src/
  if (from === 'shared' && toIsSrc) return true;
  // src/ui/ must not import src/panels/ or src/App.tsx
  if (from === 'src/ui' && to === 'src/panels') return true;
  if (from === 'src/ui' && toRel === 'src/App.tsx') return true;
  return false;
}

const toPosix = (p: string): string => p.split(path.sep).join('/');

export function buildDepGraph(): DepGraphResult {
  const dirs = [
    path.join(REPO_ROOT, 'src'),
    path.join(REPO_ROOT, 'electron'),
  ];

  const files = dirs.flatMap(sourceFiles);
  const nodeSet = new Set(
    files.map((f) => toPosix(path.relative(REPO_ROOT, f)))
  );

  const edges: DepGraphEdge[] = [];
  const edgeSet = new Set<string>();

  for (const file of files) {
    const fromRel = toPosix(path.relative(REPO_ROOT, file));
    let src: string;
    try {
      src = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const spec of extractImports(src)) {
      const abs = resolveSpec(file, spec);
      if (!abs) continue;
      const toRel = toPosix(path.relative(REPO_ROOT, abs));
      if (!nodeSet.has(toRel)) continue;
      const key = `${fromRel}→${toRel}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push({ from: fromRel, to: toRel, violation: isViolation(fromRel, toRel) });
    }
  }

  return { nodes: [...nodeSet], edges };
}
