#!/usr/bin/env node
// One-shot layout move. Safe to rerun: a file already at its new path is skipped,
// and the rewrites no-op once the old specifiers are gone.
//
//   node scripts/move-root-files.mjs          # print the plan
//   node scripts/move-root-files.mjs --apply  # git mv and rewrite paths
//
// Electron root modules move into the domain folder for the job they do.
// Process entries stay at electron/: main, preload, morphClient, ipcHandle,
// menuTemplate, autoUpdateSupport, appPaths, windowBounds.
// Their paths are the vite entries, the tsc program excludes, and the
// appPaths root calculation.
//
// Top-level *.test.ts and *.test.tsx move under test/<domain>/, matching the
// src/ or electron/ imports they use. Harness files stay at test/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const APPLY = process.argv.includes('--apply');

const ELECTRON_STAY = new Set([
  'main.ts',
  'preload.ts',
  'morphClient.ts',
  'ipcHandle.ts',
  'menuTemplate.ts',
  'autoUpdateSupport.ts',
  'appPaths.ts',
  'windowBounds.ts',
]);

/** @type {Record<string, string>} old repo-relative path -> new */
const FOLDERS = {
  'project.ts': 'project',
  'starter.ts': 'project',
  'scaffold.ts': 'project',
  'watch.ts': 'project',
  'assertInProject.ts': 'project',
  'injectedRoutes.ts': 'project',
  'nodeBin.ts': 'project',
  'githubOpen.ts': 'project',
  'assets.ts': 'assets',
  'dev.ts': 'preview',
  'devProbe.ts': 'preview',
  'netProbe.ts': 'preview',
  'terminal.ts': 'preview',
  'run.ts': 'preview',
  'previewWorktree.ts': 'preview',
  'thumbs.ts': 'preview',
  'astroParser.ts': 'parse',
  'htmlText.ts': 'parse',
  'markdownParser.ts': 'parse',
  'pages.ts': 'parse',
  'jsCollections.ts': 'parse',
  'conflicts.ts': 'parse',
  'pageModelWire.ts': 'parse',
  'cssVars.ts': 'style',
  'styles.ts': 'style',
  'breakpoints.ts': 'style',
  'columnGuides.ts': 'style',
  'propertyDefinitions.ts': 'properties',
  'propertyRename.ts': 'properties',
  'propertyConsumers.ts': 'properties',
  'propertySyntax.ts': 'properties',
  'propertyOrigins.ts': 'properties',
  'propertyContracts.ts': 'properties',
  'readComponentProperties.ts': 'properties',
  'componentPropertiesIpc.ts': 'properties',
  'componentFile.ts': 'properties',
  'componentUsage.ts': 'properties',
  'framework.ts': 'design-system',
  'designSystemMigrate.ts': 'design-system',
  'designSystemProject.ts': 'design-system',
};

const TEST_STAY = new Set([
  'test/setup.ts',
  'test/README.md',
  'test/expectations.json',
  'test/buildPatterns.ts',
  'test/walkFiles.ts',
  'test/loadElectronTs.cjs',
  'test/loadPreload.ts',
]);

const NAME_RULES = [
  [/ide-/, 'ide'],
  [/style|dead-css|opened-class/, 'style-panel'],
  [/panel|vars-row/, 'panels'],
  [/canvas|gap-bands|hover-/, 'canvas'],
  [/breakpoint/, 'breakpoints'],
  [/shortcut|accelerator/, 'shortcuts'],
  [/tour/, 'tours'],
  [/^git|[^a-z]git/, 'git'],
  [/wordpress|wp-/, 'wp'],
  [/cms/, 'content'],
  [/framework|design-system/, 'design-system'],
  [/code-editor|code-search|codemirror/, 'code-dock'],
  [/field-focus|popover|segmented|press-does-not-scroll/, 'ui'],
  [/icon-catalog/, 'icons'],
  [/instance-root|loop-source|undo-reach/, 'page'],
  [/bridge|preload-sandbox|morph-bundle|unpacked-parser|productionbuild|mac-universal/, 'electron'],
  [/readme-bridge/, 'ipc'],
  [/product-identity/, 'shell'],
];

function rel(p) {
  return path.relative(ROOT, p).split(path.sep).join('/');
}

function abs(p) {
  return path.join(ROOT, p);
}

/** @type {Map<string, string>} absolute old -> absolute new */
const moveAbs = new Map();

function addMove(oldRel, newRel) {
  if (oldRel === newRel) return;
  moveAbs.set(abs(oldRel), abs(newRel));
}

const rootTs = fs.readdirSync(abs('electron')).filter((n) => n.endsWith('.ts') && fs.statSync(abs(path.join('electron', n))).isFile());
const unknown = [];
for (const name of rootTs) {
  if (ELECTRON_STAY.has(name)) continue;
  const folder = FOLDERS[name];
  if (!folder) unknown.push(name);
  else addMove(`electron/${name}`, `electron/${folder}/${name}`);
}
if (unknown.length) {
  console.error('Unclassified electron root files:', unknown.join(', '));
  process.exit(1);
}

function classifyTest(oldRel) {
  const text = fs.readFileSync(abs(oldRel), 'utf8');
  const scores = new Map();
  const bump = (key) => scores.set(key, (scores.get(key) ?? 0) + 1);
  for (const m of text.matchAll(/['"](\.\.?\/[^'"]+)['"]/g)) {
    const spec = m[1].split('?')[0];
    const resolved = path.resolve(path.dirname(abs(oldRel)), spec);
    const r = rel(resolved);
    if (r.startsWith('src/')) {
      const top = r.split('/')[1];
      bump(top && !top.includes('.') ? top : 'shell');
    }
    else if (r.startsWith('electron/')) bump('electron');
    else if (r.startsWith('shared/')) bump('shared');
  }
  if (scores.size) {
    return [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
  }
  const base = path.basename(oldRel).toLowerCase();
  for (const [re, bucket] of NAME_RULES) {
    if (re.test(base)) return bucket;
  }
  return 'misc';
}

const testRootFiles = fs.readdirSync(abs('test')).filter((n) => {
  const p = `test/${n}`;
  if (TEST_STAY.has(p)) return false;
  if (!fs.statSync(abs(p)).isFile()) return false;
  return n.endsWith('.test.ts') || n.endsWith('.test.tsx');
});

const buckets = new Map();
for (const name of testRootFiles) {
  const oldRel = `test/${name}`;
  const bucket = classifyTest(oldRel);
  const dest = `test/${bucket}/${name}`;
  if (fs.existsSync(abs(dest)) && abs(dest) !== abs(oldRel)) {
    console.error(`Collision: ${oldRel} -> ${dest}`);
    process.exit(1);
  }
  addMove(oldRel, dest);
  const list = buckets.get(bucket) ?? [];
  list.push(name);
  buckets.set(bucket, list);
}

const SPEC = /(?:\bfrom\s+|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"])(\.\.?\/[^'"]+)\1/g;
const MD_LINK = /\]\(([^)\s]+)\)/g;

function locate(fromFile, bare) {
  const base = path.resolve(path.dirname(fromFile), bare);
  const candidates = [base];
  if (!path.extname(bare)) {
    for (const ext of ['.ts', '.tsx', '.js', '.mjs', '.cjs']) candidates.push(base + ext);
  }
  for (const candidate of candidates) {
    if (moveAbs.has(candidate) || fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function rewriteSpecs(content, oldFile) {
  const rewriteOne = (spec) => {
    const bare = spec.split('?')[0];
    const query = spec.includes('?') ? spec.slice(spec.indexOf('?')) : '';
    const resolved = locate(oldFile, bare);
    if (!resolved) return spec;
    const newTarget = moveAbs.get(resolved) ?? resolved;
    const newFrom = moveAbs.get(oldFile) ?? oldFile;
    let next = path.relative(path.dirname(newFrom), newTarget).split(path.sep).join('/');
    if (!path.extname(bare)) next = next.replace(/\.(ts|tsx|js|mjs|cjs)$/, '');
    if (!next.startsWith('.')) next = `./${next}`;
    return next + query;
  };
  content = content.replace(SPEC, (full, q, spec) => full.replace(spec, rewriteOne(spec)));
  content = content.replace(MD_LINK, (full, spec) => {
    if (!spec.startsWith('.')) return full;
    const next = rewriteOne(spec);
    return next === spec ? full : full.replace(spec, next);
  });
  return content;
}

function extSpec(fromRelPath, toRelPath) {
  let next = path.relative(path.dirname(fromRelPath), toRelPath).split(path.sep).join('/').replace(/\.ts$/, '');
  if (!next.startsWith('.')) next = `./${next}`;
  return `\`${next}\${MODULE_EXT}\``;
}

const DYNAMIC = [
  { file: 'electron/project.ts', from: '`./pages${MODULE_EXT}`', target: 'electron/pages.ts' },
  { file: 'electron/project.ts', from: '`./dev${MODULE_EXT}`', target: 'electron/dev.ts' },
  { file: 'electron/dev.ts', from: '`./project${MODULE_EXT}`', target: 'electron/project.ts' },
  { file: 'electron/content/content.ts', from: '`../watch${MODULE_EXT}`', target: 'electron/watch.ts' },
  { file: 'electron/wp/wp.ts', from: '`../watch${MODULE_EXT}`', target: 'electron/watch.ts' },
  { file: 'electron/componentPropertiesIpc.ts', from: '`./watch${MODULE_EXT}`', target: 'electron/watch.ts' },
];

function rewriteDynamic(content, oldRelPath) {
  for (const row of DYNAMIC) {
    if (row.file !== oldRelPath) continue;
    const newFrom = rel(moveAbs.get(abs(row.file)) ?? abs(row.file));
    const newTarget = rel(moveAbs.get(abs(row.target)) ?? abs(row.target));
    const next = extSpec(newFrom, newTarget);
    if (!content.includes(row.from)) continue;
    content = content.replaceAll(row.from, next);
  }
  if (oldRelPath === 'electron/dev.ts') {
    const newFrom = rel(moveAbs.get(abs(oldRelPath)) ?? abs(oldRelPath));
    const newTarget = rel(moveAbs.get(abs('electron/astroParser.ts')));
    const spec = extSpec(newFrom, newTarget);
    const from = '.join(__dirname, `astroParser${MODULE_EXT}`)';
    const to = `.join(__dirname, ${spec})`;
    if (content.includes(from)) content = content.replace(from, to);
  }
  return content;
}

function deepen(content) {
  content = content.replace(
    /__dirname(\s*,\s*)(['"])\.\.\2(?!\s*,\s*\2\.\.\2)/g,
    '__dirname$1$2..$2$1$2..$2',
  );
  content = content.replace(
    /fileURLToPath\(import\.meta\.url\)\)(\s*,\s*)(['"])\.\.\2(?!\s*,\s*\2\.\.\2)/g,
    'fileURLToPath(import.meta.url))$1$2..$2$1$2..$2',
  );
  content = content.replace(/__dirname(\s*,\s*)(['"])\.\.\//g, '__dirname$1$2../../');
  content = content.replace(
    /fileURLToPath\(import\.meta\.url\)\)(\s*,\s*)(['"])\.\.\//g,
    'fileURLToPath(import.meta.url))$1$2../../',
  );
  return content;
}

function rewritePairs(content) {
  for (const [oldA, newA] of moveAbs) {
    const oldRelPath = rel(oldA);
    const newRelPath = rel(newA);
    if (!oldRelPath.startsWith('electron/') || oldRelPath.split('/').length !== 2) continue;
    const base = path.basename(oldRelPath);
    const mid = path.dirname(newRelPath).slice('electron/'.length);
    const parts = mid.split('/');
    const re = new RegExp(`(['"])electron\\1(\\s*,\\s*)(['"])${base.replaceAll('.', '\\.')}\\3`, 'g');
    content = content.replace(re, (m, q1, sep, q2) => {
      const mids = parts.map((p) => `${q2}${p}${q2}`).join(sep);
      return `${q1}electron${q1}${sep}${mids}${sep}${q2}${base}${q2}`;
    });
  }
  return content;
}

function rewriteStrings(content) {
  const pairs = [];
  for (const [oldA, newA] of moveAbs) {
    pairs.push([rel(oldA), rel(newA)]);
  }
  pairs.push(
    ['dist/electron/astroParser.js', 'dist/electron/parse/astroParser.js'],
    ['dist/electron/htmlText.js', 'dist/electron/parse/htmlText.js'],
  );
  pairs.sort((a, b) => b[0].length - a[0].length);
  for (const [from, to] of pairs) content = content.replaceAll(from, to);
  return content;
}

const SKIP_DIR = new Set(['node_modules', 'dist', 'release', '.git', '.cursor', '.tmp', '.audit', '.vitest']);
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.md', '.json', '.yml', '.css']);

function* files() {
  const stack = [ROOT];
  while (stack.length) {
    const dir = stack.pop();
    for (const name of fs.readdirSync(dir)) {
      if (SKIP_DIR.has(name)) continue;
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      if (st.isDirectory()) stack.push(p);
      else if (TEXT_EXT.has(path.extname(name)) && name !== 'pnpm-lock.yaml') yield p;
    }
  }
}

console.log(`Electron moves: ${[...moveAbs.keys()].filter((p) => rel(p).startsWith('electron/')).length}`);
console.log('Test buckets:');
for (const [bucket, names] of [...buckets.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${names.length.toString().padStart(4)} test/${bucket}/`);
}
const misc = buckets.get('misc') ?? [];
if (misc.length) console.log('misc:', misc.join(', '));

if (!APPLY) {
  console.log('Dry run. Pass --apply to move.');
  process.exit(0);
}

function resolveBare(fromDir, bare) {
  const base = path.resolve(fromDir, bare);
  const candidates = [base];
  if (!path.extname(bare)) {
    for (const ext of ['.ts', '.tsx', '.js', '.mjs', '.cjs']) candidates.push(base + ext);
  } else if (bare.endsWith('.js')) {
    candidates.push(base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx'));
  } else if (bare.endsWith('.jsx')) {
    candidates.push(base.replace(/\.jsx$/, '.tsx'), base.replace(/\.jsx$/, '.ts'));
  }
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

// Imports written for test/<file> that omitted an extension were not rewritten on
// the first pass. If the specifier does not resolve from the file's directory,
// try the parent directory, which is where that test used to live.
function repairShiftedSpecs(content, file) {
  return content.replace(SPEC, (full, q, spec) => {
    const bare = spec.split('?')[0];
    const query = spec.includes('?') ? spec.slice(spec.indexOf('?')) : '';
    if (resolveBare(path.dirname(file), bare)) return full;
    const found = resolveBare(path.dirname(path.dirname(file)), bare);
    if (!found) return full;
    let next = path.relative(path.dirname(file), found).split(path.sep).join('/');
    if (!path.extname(bare)) next = next.replace(/\.(ts|tsx|js|mjs|cjs)$/, '');
    else if (bare.endsWith('.js')) next = next.replace(/\.tsx?$/, '.js');
    else if (bare.endsWith('.jsx')) next = next.replace(/\.tsx?$/, '.jsx');
    if (!next.startsWith('.')) next = `./${next}`;
    return full.replace(spec, next + query);
  });
}

const self = abs('scripts/move-root-files.mjs');
const planned = new Map();
for (const file of files()) {
  if (file === self) continue;
  const oldRelPath = rel(file);
  const original = fs.readFileSync(file, 'utf8');
  let content = original;
  if (rel(file).startsWith('test/')) content = repairShiftedSpecs(content, file);
  const next = rewriteStrings(
    rewritePairs(
      rewriteDynamic(
        (moveAbs.has(file) && oldRelPath.startsWith('test/') ? deepen : (s) => s)(
          rewriteSpecs(content, file),
        ),
        oldRelPath,
      ),
    ),
  );
  if (next !== original) planned.set(file, next);
}

for (const [oldA, newA] of moveAbs) {
  if (fs.existsSync(oldA)) {
    fs.mkdirSync(path.dirname(newA), { recursive: true });
    execFileSync('git', ['mv', oldA, newA], { cwd: ROOT });
  } else if (!fs.existsSync(newA)) {
    throw new Error(`Missing ${rel(oldA)}`);
  }
}

for (const [file, content] of planned) {
  const dest = moveAbs.get(file) ?? file;
  fs.writeFileSync(dest, content);
}

console.log(`Rewrote ${planned.size} files.`);
