#!/usr/bin/env node
//
// Static census for the editor-hubs refactor (phases A–F).
// Report, not a gate — like roundtrip-report. Re-run after each phase lands
// and diff against docs/arch/refactor/baseline/<sha>.json.
//
//   pnpm census:refactor
//   node scripts/refactor-census.mjs --no-write   # stdout JSON only
//
// Judge max-file size, compositor store wiring, type bags, and (after A)
// chrome hitch counts. Do not judge installer size or total LOC as success.

import { gzipSync } from 'node:zlib';
import { execSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'release',
  'build',
  '.astro',
]);
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.mjs']);
const IMPORT_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);
const HUBS = [
  'src/App.tsx',
  'src/style-panel/EmbedEditor.tsx',
  'src/style-panel/clip-path/ClipPath.tsx',
  'src/style-panel/embed-editor.css',
  'src/panels/manager-views.css',
  'src/styles.css',
  'src/page/pageModel.ts',
  'src/page/usePageStore.ts',
  'src/page/usePageModel.ts',
  'src/canvas/useCanvasStore.ts',
  'src/workspace/useWorkspaceStore.ts',
  'src/style-panel/useStyleStore.ts',
];
const BAG_TYPES = [
  { id: 'Node', file: 'src/page/pageModel.ts', exportName: 'Node' },
  { id: 'PropValue', file: 'src/page/pageModel.ts', exportName: 'PropValue' },
  { id: 'EditStackEntry', file: 'src/page/usePageStore.ts', exportName: 'EditStackEntry' },
  { id: 'ProjectScan', file: 'src/page/usePageStore.ts', exportName: 'ProjectScan' },
  { id: 'CodeWin', file: 'src/workspace/useWorkspaceStore.ts', exportName: 'CodeWin' },
];
const WIDGET_SUSPECTS = [
  'src/ui/Select.tsx',
  'src/style-panel/components/Select.tsx',
  'src/ui/SegmentedControl.tsx',
  'src/style-panel/components/SegmentedControl.tsx',
  'src/ui/Tooltip.tsx',
  'src/shortcuts/ShortcutTooltip.tsx',
  'src/ui/Code.tsx',
  'src/ui/CodeEditor.tsx',
  'src/ui/StyleEditor.tsx',
  'src/ui/ExprInput.tsx',
];
const STORE_HOOKS = [
  'useSelectionStore',
  'useCanvasStore',
  'useWorkspaceStore',
  'usePageStore',
  'useGitStore',
  'useStyleStore',
  'useToursStore',
];
const COMPOSITOR = 'src/App.tsx';

function walk(dir, files = []) {
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function lineCount(text) {
  if (!text) return 0;
  const n = text.split('\n').length;
  return text.endsWith('\n') ? n - 1 : n;
}

function read(relPath) {
  const abs = path.join(ROOT, relPath);
  if (!existsSync(abs)) return null;
  return readFileSync(abs, 'utf8');
}

function git(cmd) {
  try {
    return execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function countMatches(text, rx) {
  if (!text) return 0;
  const flags = rx.flags.includes('g') ? rx.flags : rx.flags + 'g';
  const copy = new RegExp(rx.source, flags);
  return [...text.matchAll(copy)].length;
}

function typeHasIndexSignature(source, exportName) {
  if (!source) return null;
  const start = source.search(
    new RegExp(`export (?:type|interface) ${exportName}\\b`),
  );
  if (start < 0) return null;
  // Stop at the next top-level export, so a closed type is not marked a bag
  // by the open one declared after it.
  const rest = source.slice(start + 1);
  const next = rest.search(/\nexport /);
  const slice = source.slice(start, next < 0 ? undefined : start + 1 + next);
  return /\[key:\s*string\]:\s*unknown/.test(slice);
}

function analyzeCompositor(source) {
  const full = [];
  const selectors = [];
  if (!source) return { full, selectors, prototypeImport: false };

  for (const hook of STORE_HOOKS) {
    const fullRx = new RegExp(
      `const\\s*\\{([^}]*)\\}\\s*=\\s*${hook}\\(\\s*\\)`,
      'gs',
    );
    for (const m of source.matchAll(fullRx)) {
      const keys = m[1]
        .split(',')
        .map((k) => k.replace(/\/\/.*$/, '').split(':')[0].trim())
        .filter((k) => k && !k.startsWith('...'));
      full.push({ hook, keyCount: keys.length, keys });
    }
    const selRx = new RegExp(`${hook}\\s*\\(`, 'g');
    const callCount = countMatches(source, selRx);
    const fullCount = full.filter((f) => f.hook === hook).length;
    const selectorCount = Math.max(0, callCount - fullCount);
    if (selectorCount > 0) {
      selectors.push({ hook, calls: selectorCount });
    }
  }

  return {
    full,
    selectors,
    prototypeImport: /from\s+['"]\.\/prototypes\//.test(source),
    pageStoreImportsSelection: false,
  };
}

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.normalize(path.join(path.dirname(fromFile), spec));
  const stripped = base.replace(/\.(jsx)$/i, '.tsx').replace(/\.(js)$/i, '.ts');
  const tries = [
    base,
    stripped,
    base + '.ts',
    base + '.tsx',
    base + '.js',
    base + '.jsx',
    base + '.mjs',
    base + '.css',
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ];
  for (const t of tries) {
    if (existsSync(t) && statSync(t).isFile()) return rel(t);
  }
  return null;
}

function collectImporters() {
  const files = walk(path.join(ROOT, 'src'))
    .concat(walk(path.join(ROOT, 'electron')))
    .concat(walk(path.join(ROOT, 'shared')))
    .filter((f) => IMPORT_EXT.has(path.extname(f)));
  /** @type {Map<string, string[]>} */
  const byTarget = new Map();
  const fromRx = /(?:from|import)\s+['"]([^'"]+)['"]/g;
  const dynRx = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const specs = new Set();
    for (const rx of [fromRx, dynRx]) {
      rx.lastIndex = 0;
      for (const m of text.matchAll(rx)) specs.add(m[1]);
    }
    for (const spec of specs) {
      const target = resolveImport(file, spec);
      if (!target) continue;
      const list = byTarget.get(target) ?? [];
      list.push(rel(file));
      byTarget.set(target, list);
    }
  }
  return byTarget;
}

function distCensus() {
  const dir = path.join(ROOT, 'dist', 'assets');
  if (!existsSync(dir)) {
    return { present: false, files: [], classified: null };
  }
  const files = readdirSync(dir)
    .filter((n) => /\.(js|css)$/.test(n))
    .map((n) => {
      const abs = path.join(dir, n);
      const st = statSync(abs);
      const buf = readFileSync(abs);
      return {
        name: n,
        bytes: st.size,
        gzipBytes: gzipSync(buf).length,
        mtime: st.mtime.toISOString().slice(0, 10),
      };
    })
    .sort((a, b) => b.bytes - a.bytes);

  function pick(pred) {
    return files.filter((f) => pred(f.name));
  }
  const classified = {
    mainJs: pick((n) => /^index-.*\.js$/.test(n)),
    mainCss: pick((n) => /^index-.*\.css$/.test(n)),
    clipPathJs: pick((n) => /^ClipPath-.*\.js$/.test(n)),
    clipPathCss: pick((n) => /^ClipPath-.*\.css$/.test(n)),
    monacoJs: pick((n) => /^monaco-editor-.*\.js$/.test(n)),
    monacoCss: pick((n) => /^monaco-editor-.*\.css$/.test(n)),
    monacoWorkers: pick((n) => /\.worker-.*\.js$/.test(n)),
  };
  return { present: true, files, classified };
}

function grepRoots(pattern, roots, exts) {
  const rx = new RegExp(pattern, 'g');
  let count = 0;
  const files = [];
  for (const rootName of roots) {
    for (const abs of walk(path.join(ROOT, rootName))) {
      if (exts && !exts.has(path.extname(abs))) continue;
      const text = readFileSync(abs, 'utf8');
      const n = countMatches(text, rx);
      if (n) {
        count += n;
        files.push({ file: rel(abs), count: n });
      }
    }
  }
  files.sort((a, b) => b.count - a.count);
  return { count, files };
}

function srcFileStats() {
  const files = walk(path.join(ROOT, 'src')).filter((f) =>
    CODE_EXT.has(path.extname(f)),
  );
  const rows = files.map((abs) => {
    const text = readFileSync(abs, 'utf8');
    return { file: rel(abs), lines: lineCount(text) };
  });
  rows.sort((a, b) => b.lines - a.lines);
  return {
    fileCount: rows.length,
    lineCount: rows.reduce((s, r) => s + r.lines, 0),
    over400: rows.filter((r) => r.lines > 400).length,
    over600: rows.filter((r) => r.lines > 600).length,
    over1000: rows.filter((r) => r.lines > 1000).length,
    largest: rows.slice(0, 20),
  };
}

function buildCensus() {
  const pkg = JSON.parse(read(path.join('package.json')));
  const compositorSrc = read(COMPOSITOR);
  const pageStoreSrc = read('src/page/usePageStore.ts');
  const compositor = analyzeCompositor(compositorSrc);
  compositor.pageStoreImportsSelection = /from ['"][^'"]*useSelectionStore/.test(
    pageStoreSrc ?? '',
  );

  const srcStats = srcFileStats();
  const hubs = HUBS.map((file) => {
    const text = read(file);
    return {
      file,
      present: text != null,
      lines: text ? lineCount(text) : 0,
    };
  });

  const bags = BAG_TYPES.map((t) => ({
    ...t,
    hasIndexSignature: typeHasIndexSignature(read(t.file), t.exportName),
  }));

  const importers = collectImporters();
  const widgets = WIDGET_SUSPECTS.map((file) => ({
    file,
    present: existsSync(path.join(ROOT, file)),
    importerCount: (importers.get(file) ?? []).length,
    importers: (importers.get(file) ?? []).sort(),
  }));

  const editorViewFiles = grepRoots(
    "from ['\"](@codemirror/view|codemirror)['\"]",
    ['src'],
    IMPORT_EXT,
  );

  const undoCommands = grepRoots(
    '(?:export\\s+)?(?:type|interface)\\s+UndoCommand\\b',
    ['src'],
    IMPORT_EXT,
  );

  const avbDocs = grepRoots('window\\.avb', ['src', 'electron', 'shared', 'docs'], new Set(['.md', '.ts', '.tsx']));
  const bridgeLive = grepRoots('window\\.bridge', ['src', 'electron', 'shared'], new Set(['.md', '.ts', '.tsx']));

  const deviceSrc = grepRoots('\\bdevice\\b', ['src'], IMPORT_EXT);
  const breakpointSrc = grepRoots('\\bbreakpoint\\b', ['src'], IMPORT_EXT);

  const indexSigs = grepRoots('\\[key:\\s*string\\]:\\s*unknown', ['src'], IMPORT_EXT);

  const gsapPkg = Boolean(pkg.dependencies?.gsap || pkg.devDependencies?.gsap);
  const gsapImports = grepRoots(
    "from ['\"]gsap(?:/[^'\"]*)?['\"]",
    ['src', 'electron', 'shared'],
    IMPORT_EXT,
  );

  const hostLeftover = grepRoots(
    '\\b(getHost|onHostChange|setHost)\\b',
    ['src'],
    IMPORT_EXT,
  );

  const clipPathPreset = {
    file: 'src/style-panel/clip-path/ClipPath.tsx',
    privatePresetMenu: /\bpresetDropdownRef\b/.test(read('src/style-panel/clip-path/ClipPath.tsx') ?? ''),
  };

  const dist = distCensus();

  return {
    kind: 'atom-crafter-refactor-census',
    version: 1,
    capturedAt: new Date().toISOString(),
    git: {
      sha: git('git rev-parse HEAD'),
      short: git('git rev-parse --short HEAD'),
      subject: git('git log -1 --format=%s'),
      branch: git('git rev-parse --abbrev-ref HEAD'),
      dirty: git('git status --porcelain') ? true : false,
    },
    product: { name: pkg.productName ?? pkg.name, version: pkg.version },
    programme: 'editor-hubs A–F',
    judge: {
      success: [
        'max hub file lines (App, EmbedEditor, ClipPath)',
        'compositor full-store destructures → selectors',
        'Node/PropValue index signatures gone',
        'one UndoCommand type on the page/style stack',
        'device → breakpoint in TS identifiers',
        'window.avb gone from live-bridge READMEs',
        'widget forks merged or written down as load-bearing splits',
      ],
      notSuccess: [
        'total src line count (may rise)',
        'Mac installer / Electron size',
        'parser round-trip / astro dev boot',
      ],
    },
    hubs,
    src: srcStats,
    compositor,
    types: {
      bags,
      indexSignaturesInSrc: indexSigs.count,
      undoCommandDecls: undoCommands.files.map((f) => f.file),
    },
    words: {
      windowAvb: { count: avbDocs.count, files: avbDocs.files.slice(0, 20) },
      windowBridge: { count: bridgeLive.count },
      deviceInSrc: { count: deviceSrc.count, topFiles: deviceSrc.files.slice(0, 10) },
      breakpointInSrc: { count: breakpointSrc.count },
    },
    leftovers: {
      hostPubSub: hostLeftover.files.map((f) => f.file),
      clipPathPreset,
      animationsPrototypeImportedByCompositor: compositor.prototypeImport,
      pageStoreImportsSelection: compositor.pageStoreImportsSelection,
    },
    widgets,
    codemirrorSurfaces: editorViewFiles.files.map((f) => f.file),
    deps: {
      gsapInPackageJson: gsapPkg,
      gsapProductionImports: gsapImports.count,
      gsapImportFiles: gsapImports.files.map((f) => f.file),
    },
    dist,
    chromeHitch: mergeChromeHitch({
      status: 'unmeasured',
      protocol: [
        'Open a normal project page (not an empty file).',
        'DEV-only: wrap the compositor in React Profiler (or a render counter).',
        'Actions: show a toast; hover a navigator row; canvas class report; scrub a style value.',
        'Record compositor render count per action. After Phase A, toast/hover/class-report must not re-render the compositor on unrelated fields. Preview morph and project open stay the same.',
      ],
      counts: null,
    }),
  };
}

/** Optional measured hitch counts: docs/arch/refactor/baseline/hitch-counts.json */
function mergeChromeHitch(fallback) {
  const hitchPath = path.join(
    ROOT,
    'docs',
    'arch',
    'refactor',
    'baseline',
    'hitch-counts.json',
  );
  if (!existsSync(hitchPath)) return fallback;
  try {
    const measured = JSON.parse(readFileSync(hitchPath, 'utf8'));
    return {
      ...fallback,
      ...measured,
      protocol: measured.protocol ?? fallback.protocol,
    };
  } catch {
    return fallback;
  }
}

function fmtBytes(n) {
  if (n == null) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function firstBytes(list) {
  return list?.[0]?.bytes ?? null;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const PIN_SHORT = 'c758788';

function fmtDelta(n) {
  if (n == 0) return '<span class="delta flat">0</span>';
  const cls = n < 0 ? 'down' : 'up';
  const sign = n > 0 ? '+' : '';
  return `<span class="delta ${cls}">${sign}${n}</span>`;
}

function hubOf(c, file) {
  return (c.hubs ?? []).find((h) => h.file === file) ?? null;
}

function fullFieldTotal(c) {
  return (c.compositor?.full ?? []).reduce((s, h) => s + (h.keyCount ?? 0), 0);
}

function selectorCallTotal(c) {
  return (c.compositor?.selectors ?? []).reduce((s, h) => s + (h.calls ?? 0), 0);
}

function censusNav(here) {
  const items = [
    ['index.html', 'Before'],
    ['compare.html', 'Compare'],
    ['../phase-a-stop-the-bleeding.html', 'A'],
    ['../phase-b-compositor.html', 'B'],
    ['../phase-c-style-brain.html', 'C'],
    ['../phase-d-history-and-wires.html', 'D'],
    ['../phase-e-types.html', 'E'],
    ['../phase-f-widgets.html', 'F'],
  ];
  return items
    .map(([href, label]) => {
      const cls = href === here ? ' class="here"' : '';
      return `<a${cls} href="${href}">${label}</a>`;
    })
    .join('\n    ');
}

function renderHtml(c, { here = 'index.html', kicker } = {}) {
  const short = c.git.short ?? 'unknown';
  const isPin = short === PIN_SHORT;
  const hubRows = c.hubs
    .map(
      (h) =>
        `<tr><td><code>${escapeHtml(h.file)}</code></td><td>${h.present ? h.lines : 'missing'}</td></tr>`,
    )
    .join('\n');
  const largeRows = c.src.largest
    .map(
      (h) =>
        `<tr><td><code>${escapeHtml(h.file)}</code></td><td>${h.lines}</td></tr>`,
    )
    .join('\n');
  const fullRows = c.compositor.full
    .map(
      (h) =>
        `<tr><td><code>${escapeHtml(h.hook)}</code></td><td>${h.keyCount} fields</td></tr>`,
    )
    .join('\n');
  const selRows =
    c.compositor.selectors
      .map(
        (h) =>
          `<tr><td><code>${escapeHtml(h.hook)}</code></td><td>${h.calls} selector call(s)</td></tr>`,
      )
      .join('\n') || '<tr><td colspan="2">None besides the full destructures.</td></tr>';
  const bagRows = c.types.bags
    .map(
      (b) =>
        `<tr><td>${escapeHtml(b.id)}</td><td><code>${escapeHtml(b.file)}</code></td><td>${
          b.hasIndexSignature == null
            ? 'missing'
            : b.hasIndexSignature
              ? 'bag'
              : 'closed'
        }</td></tr>`,
    )
    .join('\n');
  const widgetRows = c.widgets
    .map(
      (w) =>
        `<tr><td><code>${escapeHtml(w.file)}</code></td><td>${
          w.present ? w.importerCount : 'absent'
        }</td></tr>`,
    )
    .join('\n');
  const undo = c.types.undoCommandDecls
    .map((f) => `<li><code>${escapeHtml(f)}</code></li>`)
    .join('\n');
  const d = c.dist.classified;
  const distBlock = c.dist.present
    ? `<table>
  <thead><tr><th>Chunk</th><th>Bytes</th><th>Human</th></tr></thead>
  <tbody>
    <tr><td>Main JS</td><td>${firstBytes(d.mainJs) ?? '—'}</td><td>${fmtBytes(firstBytes(d.mainJs))} (${fmtBytes(d.mainJs[0]?.gzipBytes)} gzip)</td></tr>
    <tr><td>Main CSS</td><td>${firstBytes(d.mainCss) ?? '—'}</td><td>${fmtBytes(firstBytes(d.mainCss))} (${fmtBytes(d.mainCss[0]?.gzipBytes)} gzip)</td></tr>
    <tr><td>ClipPath JS (lazy)</td><td>${firstBytes(d.clipPathJs) ?? '—'}</td><td>${fmtBytes(firstBytes(d.clipPathJs))} (${fmtBytes(d.clipPathJs[0]?.gzipBytes)} gzip)</td></tr>
    <tr><td>ClipPath CSS</td><td>${firstBytes(d.clipPathCss) ?? '—'}</td><td>${fmtBytes(firstBytes(d.clipPathCss))}</td></tr>
    <tr><td>Monaco JS</td><td>${firstBytes(d.monacoJs) ?? '—'}</td><td>${fmtBytes(firstBytes(d.monacoJs))} (${fmtBytes(d.monacoJs[0]?.gzipBytes)} gzip)</td></tr>
    <tr><td>Monaco workers (sum)</td><td>${d.monacoWorkers.reduce((s, f) => s + f.bytes, 0)}</td><td>${fmtBytes(d.monacoWorkers.reduce((s, f) => s + f.bytes, 0))}</td></tr>
  </tbody>
</table>
<p class="meta">Dist mtime on main JS: ${escapeHtml(d.mainJs[0]?.mtime ?? 'unknown')}. Re-run <code>pnpm build</code> then this census after a phase if you need a fresh chunk table.</p>`
    : '<p>No <code>dist/assets</code>. Run <code>pnpm build</code> then re-run the census.</p>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Refactor census — ${escapeHtml(short)}</title>
<link rel="stylesheet" href="../maps.css">
</head>
<body>
<div class="wrap">
<header>
  <div class="kicker">${escapeHtml(
    kicker ??
      (isPin
        ? 'Editor-hubs · before A–F'
        : `Editor-hubs · ${c.git.branch ?? 'snapshot'}`),
  )}</div>
  <h1>Refactor census</h1>
  <p class="lede">${
    isPin
      ? 'Pinned snapshot so later phases have a comparison. This is a report, not a test gate. Success is smaller hubs, selector subscriptions, honest types, and hitch-free chrome — not a smaller installer.'
      : 'Snapshot after a phase. Diff against the pinned before census. This is a report, not a test gate.'
  }</p>
  <p class="meta">${escapeHtml(c.product.name)} ${escapeHtml(c.product.version)} · <code>${escapeHtml(short)}</code> · ${escapeHtml(c.git.subject ?? '')} · captured ${escapeHtml(c.capturedAt)}</p>
  <nav class="bar">
    <a href="../index.html">Outcomes</a>
    ${censusNav(here)}
  </nav>
</header>

<div class="callout info">
  <strong>How to re-run</strong>
  <code>pnpm census:refactor</code> writes JSON beside this page (named for HEAD) and refreshes this HTML. Diff the JSON after a phase PR. Chrome hitch counts stay empty until a DEV Profiler pass.
</div>
<div class="callout cause">
  <strong>Do not treat as the scoreboard</strong>
  Total <code>src/</code> lines (${c.src.lineCount}), GitHub additions, or the Mac installer. Those can rise or stay flat while the programme works.
</div>

<h2>Hubs</h2>
<table>
  <thead><tr><th>File</th><th>Lines</th></tr></thead>
  <tbody>
${hubRows}
  </tbody>
</table>
<p><code>src/</code>: ${c.src.fileCount} files, ${c.src.lineCount} lines, ${c.src.over400} over 400, ${c.src.over600} over 600, ${c.src.over1000} over 1000.</p>

<h2>Largest src files</h2>
<table>
  <thead><tr><th>File</th><th>Lines</th></tr></thead>
  <tbody>
${largeRows}
  </tbody>
</table>

<h2>Compositor store wiring</h2>
<p>Full-store destructures in <code>App.tsx</code> (Phase A target: named selectors; click handlers read snapshots at call time).</p>
<table>
  <thead><tr><th>Hook</th><th>Now</th></tr></thead>
  <tbody>
${fullRows}
${selRows}
  </tbody>
</table>
<ul>
  <li>Animations prototype imported by compositor: <strong>${c.leftovers.animationsPrototypeImportedByCompositor ? 'yes' : 'no'}</strong></li>
  <li>Page store imports selection store (ADR-0009): <strong>${c.leftovers.pageStoreImportsSelection ? 'yes' : 'no'}</strong></li>
  <li>Host pub/sub leftovers (<code>getHost</code> / <code>onHostChange</code> / <code>setHost</code>): ${
    c.leftovers.hostPubSub.length
      ? c.leftovers.hostPubSub.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ')
      : 'none'
  }</li>
</ul>

<h2>Types</h2>
<table>
  <thead><tr><th>Type</th><th>Home</th><th>Index signature</th></tr></thead>
  <tbody>
${bagRows}
  </tbody>
</table>
<p><code>[key: string]: unknown</code> in <code>src/</code>: ${c.types.indexSignaturesInSrc}.</p>
<p><code>UndoCommand</code> type/interface declarations:</p>
<ul>
${undo}
</ul>
<p><code>window.avb</code> hits (docs + ts): ${c.words.windowAvb.count}. Live <code>window.bridge</code> hits: ${c.words.windowBridge.count}. <code>device</code> in src: ${c.words.deviceInSrc.count}. <code>breakpoint</code> in src: ${c.words.breakpointInSrc.count}.</p>

<h2>Widgets (resolved-path importers)</h2>
<table>
  <thead><tr><th>Module</th><th>Importers</th></tr></thead>
  <tbody>
${widgetRows}
  </tbody>
</table>
<p>CodeMirror surfaces (import <code>@codemirror/view</code> or <code>codemirror</code>): ${c.codemirrorSurfaces.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ') || 'none'}.</p>
<p>ClipPath private preset menu: <strong>${c.leftovers.clipPathPreset.privatePresetMenu ? 'yes' : 'no'}</strong>. <code>gsap</code> in package.json: <strong>${c.deps.gsapInPackageJson ? 'yes' : 'no'}</strong>; production imports: ${c.deps.gsapProductionImports}.</p>

<h2>Dist chunks</h2>
${distBlock}

<h2>Chrome hitch (${escapeHtml(c.chromeHitch.status)})</h2>
${
  c.chromeHitch.status === 'measured' && c.chromeHitch.counts
    ? `<p>Automated compositor stand-in (see <code>test/compositor-hitch.test.tsx</code>). Extra compositor renders per action (0 = isolated):</p>
<table>
<thead><tr><th>Action</th><th>Extra renders</th></tr></thead>
<tbody>
${Object.entries(c.chromeHitch.counts)
  .map(
    ([k, v]) =>
      `<tr><td>${escapeHtml(k)}</td><td class="num">${escapeHtml(String(v))}</td></tr>`,
  )
  .join('\n')}
</tbody>
</table>
${c.chromeHitch.note ? `<p class="meta">${escapeHtml(c.chromeHitch.note)}</p>` : ''}`
    : `<p>Static census cannot prove hitch isolation alone. Protocol:</p>
<ol>
${c.chromeHitch.protocol.map((step) => `<li>${escapeHtml(step)}</li>`).join('\n')}
</ol>
<p class="meta">Counts: not captured in this snapshot. Drop measured values in <code>baseline/hitch-counts.json</code>.</p>`
}

<footer>
  JSON: <code>${escapeHtml(short)}.json</code> in this folder. Maps: <a href="../index.html">outcomes</a>. Compare: <a href="compare.html">phase vs pin</a>.
</footer>
</div>
</body>
</html>
`;
}

function yn(v) {
  return v ? 'yes' : 'no';
}

function renderCompare(before, after) {
  const bShort = before.git.short ?? 'before';
  const aShort = after.git.short ?? 'after';
  const hubRows = (before.hubs ?? [])
    .map((h) => {
      const a = hubOf(after, h.file);
      const afterLines = a?.present ? a.lines : null;
      const delta =
        afterLines == null ? '—' : fmtDelta(afterLines - h.lines);
      return `<tr><td><code>${escapeHtml(h.file)}</code></td><td class="num">${h.lines}</td><td class="num">${afterLines ?? 'missing'}</td><td>${delta}</td></tr>`;
    })
    .join('\n');

  const srcKeys = ['fileCount', 'lineCount', 'over400', 'over600', 'over1000'];
  const srcRows = srcKeys
    .map((k) => {
      const b = before.src[k];
      const a = after.src[k];
      return `<tr><td><code>${k}</code></td><td class="num">${b}</td><td class="num">${a}</td><td>${fmtDelta(a - b)}</td></tr>`;
    })
    .join('\n');

  const fullBefore = before.compositor.full
    .map((h) => `${escapeHtml(h.hook)} ${h.keyCount}`)
    .join(', ');
  const fullAfter = after.compositor.full.length
    ? after.compositor.full
        .map((h) => `${escapeHtml(h.hook)} ${h.keyCount}`)
        .join(', ')
    : 'none';
  const selBefore = selectorCallTotal(before);
  const selAfter = selectorCallTotal(after);
  const hostBefore = before.leftovers.hostPubSub ?? [];
  const hostAfter = after.leftovers.hostPubSub ?? [];
  const hostDropped = hostBefore.filter((f) => !hostAfter.includes(f));
  const hostAdded = hostAfter.filter((f) => !hostBefore.includes(f));

  const wordRows = [
    ['window.avb', before.words.windowAvb.count, after.words.windowAvb.count],
    ['window.bridge', before.words.windowBridge.count, after.words.windowBridge.count],
    ['device in src', before.words.deviceInSrc.count, after.words.deviceInSrc.count],
    ['breakpoint in src', before.words.breakpointInSrc.count, after.words.breakpointInSrc.count],
    [
      '[key: string]: unknown',
      before.types.indexSignaturesInSrc,
      after.types.indexSignaturesInSrc,
    ],
  ]
    .map(
      ([label, b, a]) =>
        `<tr><td>${escapeHtml(label)}</td><td class="num">${b}</td><td class="num">${a}</td><td>${fmtDelta(a - b)}</td></tr>`,
    )
    .join('\n');

  const widgetRows = (before.widgets ?? [])
    .map((w) => {
      const a = (after.widgets ?? []).find((x) => x.file === w.file);
      const bN = w.present ? w.importerCount : 'absent';
      const aN = a?.present ? a.importerCount : 'absent';
      const delta =
        typeof bN === 'number' && typeof aN === 'number' ? fmtDelta(aN - bN) : '—';
      return `<tr><td><code>${escapeHtml(w.file)}</code></td><td class="num">${bN}</td><td class="num">${aN}</td><td>${delta}</td></tr>`;
    })
    .join('\n');

  function first(c, key) {
    return c.dist?.classified?.[key]?.[0]?.bytes ?? null;
  }
  function workers(c) {
    return (c.dist?.classified?.monacoWorkers ?? []).reduce(
      (s, f) => s + f.bytes,
      0,
    );
  }
  const distKeys = [
    ['Main JS', 'mainJs'],
    ['Main CSS', 'mainCss'],
    ['ClipPath JS', 'clipPathJs'],
    ['ClipPath CSS', 'clipPathCss'],
    ['Monaco JS', 'monacoJs'],
  ];
  const distRows =
    before.dist?.present && after.dist?.present
      ? distKeys
          .map(([label, key]) => {
            const b = first(before, key);
            const a = first(after, key);
            const delta = b != null && a != null ? fmtDelta(a - b) : '—';
            return `<tr><td>${escapeHtml(label)}</td><td class="num">${b ?? '—'}</td><td class="num">${a ?? '—'}</td><td>${delta}</td></tr>`;
          })
          .concat([
            `<tr><td>Monaco workers (sum)</td><td class="num">${workers(before)}</td><td class="num">${workers(after)}</td><td>${fmtDelta(workers(after) - workers(before))}</td></tr>`,
          ])
          .join('\n')
      : '<tr><td colspan="4">Dist missing on one side. Re-run <code>pnpm build</code> then the census for a fresh chunk table.</td></tr>';

  const a6DroppedStylePanel = hostDropped.includes('src/panels/StylePanel.tsx');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Refactor census — ${escapeHtml(bShort)} → ${escapeHtml(aShort)}</title>
<link rel="stylesheet" href="../maps.css">
</head>
<body>
<div class="wrap">
<header>
  <div class="kicker">Editor-hubs · programme vs pin</div>
  <h1>Census compare</h1>
  <p class="lede">Static benchmark of the editor-hubs programme (A–F, plus mop-up on main) against the pinned before snapshot. Judge hub size, compositor wiring, types, and hitch isolation — not installer size or total LOC.</p>
  <p class="meta"><code>${escapeHtml(bShort)}</code> ${escapeHtml(before.git.subject ?? '')} → <code>${escapeHtml(aShort)}</code> ${escapeHtml(after.git.subject ?? '')} · ${escapeHtml(after.git.branch ?? '')} · captured ${escapeHtml(after.capturedAt)}</p>
  <nav class="bar">
    <a href="../index.html">Outcomes</a>
    ${censusNav('compare.html')}
  </nav>
</header>

<div class="callout good">
  <strong>Programme static scoreboard</strong>
  Full-store compositor destructures and the two leftover lies (page→selection import, prototype import) are the Phase A census proof. Hub sizes and hitch counts track later phases / mop-up.
</div>
<div class="callout info">
  <strong>How to re-run</strong>
  <code>pnpm census:refactor</code> writes <code>&lt;sha&gt;.json</code> / <code>&lt;sha&gt;.html</code> and refreshes this compare against <code>${escapeHtml(PIN_SHORT)}.json</code>. The pinned before page stays at <a href="index.html">index.html</a>.
</div>

<h2>Phase A targets</h2>
<table>
  <thead><tr><th>Check</th><th>Before</th><th>After</th><th>Verdict</th></tr></thead>
  <tbody>
<tr><td>Compositor full-store destructures</td><td>${before.compositor.full.length} hooks / ${fullFieldTotal(before)} fields<br><span class="meta">${fullBefore || 'none'}</span></td><td>${after.compositor.full.length} hooks / ${fullFieldTotal(after)} fields<br><span class="meta">${fullAfter}</span></td><td class="verdict ${after.compositor.full.length === 0 ? 'landed' : 'wait'}">${after.compositor.full.length === 0 ? 'landed' : 'still open'}</td></tr>
<tr><td>Named selector calls in compositor</td><td class="num">${selBefore}</td><td class="num">${selAfter} (${fmtDelta(selAfter - selBefore)})</td><td class="verdict ${selAfter > selBefore && after.compositor.full.length === 0 ? 'landed' : 'wait'}">${after.compositor.full.length === 0 ? 'replaced destructures' : 'incomplete'}</td></tr>
<tr><td>Animations prototype imported by compositor</td><td>${yn(before.leftovers.animationsPrototypeImportedByCompositor)}</td><td>${yn(after.leftovers.animationsPrototypeImportedByCompositor)}</td><td class="verdict ${after.leftovers.animationsPrototypeImportedByCompositor ? 'wait' : 'landed'}">${after.leftovers.animationsPrototypeImportedByCompositor ? 'still imported' : 'landed'}</td></tr>
<tr><td>Page store imports selection store (ADR-0009)</td><td>${yn(before.leftovers.pageStoreImportsSelection)}</td><td>${yn(after.leftovers.pageStoreImportsSelection)}</td><td class="verdict ${after.leftovers.pageStoreImportsSelection ? 'wait' : 'landed'}">${after.leftovers.pageStoreImportsSelection ? 'still imports' : 'landed'}</td></tr>
<tr><td><code>StylePanel</code> still in host leftover list</td><td>${hostBefore.includes('src/panels/StylePanel.tsx') ? 'yes' : 'no'}</td><td>${hostAfter.includes('src/panels/StylePanel.tsx') ? 'yes' : 'no'}</td><td class="verdict ${a6DroppedStylePanel ? 'landed' : 'wait'}">${a6DroppedStylePanel ? 'dropped (setHostCallbacks)' : 'unchanged'}</td></tr>
<tr><td>Host pub/sub leftovers (Phase C)</td><td class="num">${hostBefore.length} files</td><td class="num">${hostAfter.length} files</td><td class="verdict out">out of A</td></tr>
<tr><td>Chrome hitch counts</td><td>${before.chromeHitch.status}</td><td>${after.chromeHitch.status}${
  after.chromeHitch.status === 'measured' && after.chromeHitch.counts
    ? `<br><span class="meta">${Object.entries(after.chromeHitch.counts)
        .map(([k, v]) => `${escapeHtml(k)}=${escapeHtml(String(v))}`)
        .join(', ')}</span>`
    : ''
}</td><td class="verdict ${after.chromeHitch.status === 'measured' ? 'landed' : 'wait'}">${after.chromeHitch.status === 'measured' ? 'measured' : 'not in this census'}</td></tr>
  </tbody>
</table>
${
  hostDropped.length || hostAdded.length
    ? `<p>Host leftover dropped: ${hostDropped.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ') || 'none'}. Added: ${hostAdded.map((f) => `<code>${escapeHtml(f)}</code>`).join(', ') || 'none'}.</p>`
    : ''
}

<h2>Hubs</h2>
<p>Phase A does not extract compositor JSX, so <code>App.tsx</code> may grow (selectors + getState + reload reaction). EmbedEditor / ClipPath are Phase C.</p>
<table>
  <thead><tr><th>File</th><th>Before</th><th>After</th><th>Delta</th></tr></thead>
  <tbody>
${hubRows}
  </tbody>
</table>
<p><code>src/</code> size is not the scoreboard.</p>
<table>
  <thead><tr><th>Stat</th><th>Before</th><th>After</th><th>Delta</th></tr></thead>
  <tbody>
${srcRows}
  </tbody>
</table>

<h2>Types and words (Phase E)</h2>
<table>
  <thead><tr><th>Signal</th><th>Before</th><th>After</th><th>Delta</th></tr></thead>
  <tbody>
${wordRows}
  </tbody>
</table>
<p>Type bags still open. <code>UndoCommand</code> decls unchanged (${after.types.undoCommandDecls.length}).</p>

<h2>Widgets (Phase F)</h2>
<table>
  <thead><tr><th>Module</th><th>Before</th><th>After</th><th>Delta</th></tr></thead>
  <tbody>
${widgetRows}
  </tbody>
</table>

<h2>Dist chunks</h2>
<p>Identical bytes mean the tree was not rebuilt for this snapshot. Re-run <code>pnpm build</code> then the census if you need a fresh chunk table. Dist size is not a Phase A success metric.</p>
<table>
  <thead><tr><th>Chunk</th><th>Before</th><th>After</th><th>Delta</th></tr></thead>
  <tbody>
${distRows}
  </tbody>
</table>

<footer>
  Pin JSON: <code>${escapeHtml(bShort)}.json</code>. After JSON: <code>${escapeHtml(aShort)}.json</code>. Maps: <a href="../index.html">outcomes</a>.
</footer>
</div>
</body>
</html>
`;
}

const noWrite = process.argv.includes('--no-write');
const census = buildCensus();
const json = JSON.stringify(census, null, 2) + '\n';

if (!noWrite) {
  const outDir = path.join(ROOT, 'docs', 'arch', 'refactor', 'baseline');
  mkdirSync(outDir, { recursive: true });
  const short = census.git.short ?? 'HEAD';
  writeFileSync(path.join(outDir, `${short}.json`), json);
  writeFileSync(
    path.join(outDir, `${short}.html`),
    renderHtml(census, { here: `${short}.html` }),
  );
  writeFileSync(path.join(outDir, 'latest.json'), json);

  const pinJsonPath = path.join(outDir, `${PIN_SHORT}.json`);
  if (existsSync(pinJsonPath)) {
    const pin =
      short === PIN_SHORT
        ? census
        : JSON.parse(readFileSync(pinJsonPath, 'utf8'));
    writeFileSync(
      path.join(outDir, 'index.html'),
      renderHtml(pin, { here: 'index.html' }),
    );
    writeFileSync(
      path.join(outDir, `${PIN_SHORT}.html`),
      renderHtml(pin, { here: `${PIN_SHORT}.html` }),
    );
    if (short !== PIN_SHORT) {
      writeFileSync(path.join(outDir, 'compare.html'), renderCompare(pin, census));
    }
  } else {
    writeFileSync(
      path.join(outDir, 'index.html'),
      renderHtml(census, { here: 'index.html' }),
    );
  }

  process.stderr.write(
    `wrote docs/arch/refactor/baseline/${short}.json` +
      (short === PIN_SHORT ? ' and index.html\n' : ', latest.json, compare.html\n'),
  );
}

process.stdout.write(json);
