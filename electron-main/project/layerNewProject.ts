import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { layerStylesheetText } from '../../engine/css/layerStylesheet.ts';
import { replaceProjectText } from '../documents/projectText.ts';

const execFileAsync = promisify(execFile);

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', '.astro', 'release', '.atomcrafter']);
const PAYLOADS = ['src/styles/design-system.css', 'src/styles/framework.css', 'framework.css'];
const STYLE_SOURCE = /<style\b([^>]*)>([\s\S]*?)<\/style>/gi;
const CREATED_SHEET = 'src/styles/global.css';

type LooseRules = 'shared' | 'framework';

type Host =
  | { kind: 'style'; rel: string }
  | { kind: 'css'; rel: string; loose: LooseRules }
  | { kind: 'inject'; rel: string }
  | { kind: 'create'; rel: string };

type PayloadKind = 'imported' | 'direct' | 'unloaded';

type TextFile = { rel: string; text: string };

function basename(url: string): string {
  const clean = url.split('?')[0]?.split('#')[0]?.replace(/\\/g, '/') ?? url;
  const slash = clean.lastIndexOf('/');
  return slash === -1 ? clean : clean.slice(slash + 1);
}

function isPayloadRel(rel: string): boolean {
  return PAYLOADS.includes(rel);
}

function relativeImport(fromRel: string, toRel: string): string {
  const fromDir = path.posix.dirname(fromRel);
  let rel = path.posix.relative(fromDir, toRel);
  if (rel === '') rel = `./${path.posix.basename(toRel)}`;
  else if (!rel.startsWith('.')) rel = `./${rel}`;
  return rel;
}

function listText(dir: string): TextFile[] {
  const out: TextFile[] = [];
  const walk = (abs: string, rel: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && rel === '') continue;
      const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
      const nextAbs = path.join(abs, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(nextAbs, nextRel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (!/\.(css|astro|mjs|ts|js)$/i.test(entry.name)) continue;
      if (entry.name.startsWith('.')) continue;
      let text: string;
      try {
        text = fs.readFileSync(nextAbs, 'utf8');
      } catch {
        continue;
      }
      out.push({ rel: nextRel, text });
    }
  };
  walk(dir, '');
  return out;
}

function payloadKind(files: readonly TextFile[], rel: string): PayloadKind {
  const base = basename(rel).replace('.', '\\.');
  const cssImport = new RegExp(`@import[^;]*${base}`, 'i');
  const other = new RegExp(`(?:from\\s+|import\\s+|href\\s*=\\s*)['"][^'"]*${base}['"]`, 'i');
  let imported = false;
  let direct = false;
  for (const file of files) {
    if (file.rel === rel) continue;
    if (cssImport.test(file.text)) imported = true;
    if (other.test(file.text)) direct = true;
  }
  if (imported) return 'imported';
  if (direct) return 'direct';
  return 'unloaded';
}

function hasGlobalStyle(text: string): boolean {
  return /<style\b[^>]*\bis:global\b[^>]*>/i.test(text);
}

function findHost(files: readonly TextFile[], directPayload: string | null): Host {
  const astro = files.filter((file) => file.rel.endsWith('.astro'));
  const layouts = astro.filter((file) => file.rel.includes('/layouts/'));
  const pages = astro.filter((file) => file.rel.includes('/pages/'));
  const styled = (group: readonly TextFile[]) => group.find((file) => hasGlobalStyle(file.text));
  const styleHost = styled(layouts) ?? styled(astro);
  if (styleHost) return { kind: 'style', rel: styleHost.rel };
  const sheets = files.filter((file) => file.rel.endsWith('.css') && !isPayloadRel(file.rel));
  const sheet = sheets.find((file) => file.rel === CREATED_SHEET) ?? sheets[0];
  if (sheet) return { kind: 'css', rel: sheet.rel, loose: 'shared' };
  if (directPayload) return { kind: 'css', rel: directPayload, loose: 'framework' };
  const inject = layouts[0] ?? pages[0] ?? astro[0];
  if (inject) return { kind: 'inject', rel: inject.rel };
  return { kind: 'create', rel: CREATED_SHEET };
}

function layerAstroSource(source: string, extras: readonly string[]): string {
  let used = false;
  const styleRe = new RegExp(STYLE_SOURCE.source, 'gi');
  return source.replace(styleRe, (full, attrs: string, inner: string) => {
    const global = /is:global/i.test(attrs);
    const extra = global && !used ? extras : [];
    if (global) used = true;
    const next = layerStylesheetText(inner, extra, 'shared');
    if (next == null) return full;
    return `<style${attrs}>\n${next}</style>`;
  });
}

function insertStyle(source: string, block: string): string {
  if (source.startsWith('---')) {
    const close = source.indexOf('\n---', 3);
    if (close !== -1) {
      const lineEnd = source.indexOf('\n', close + 4);
      if (lineEnd === -1) return `${source}\n${block}`;
      return `${source.slice(0, lineEnd + 1)}${block}${source.slice(lineEnd + 1)}`;
    }
  }
  return `${block}${source}`;
}

function writeText(dir: string, rel: string, text: string): void {
  const abs = path.join(dir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  let current = '';
  try {
    current = fs.readFileSync(abs, 'utf8');
  } catch {
    current = '';
  }
  if (current === text) return;
  replaceProjectText(dir, abs, text);
}

function wireStarlight(dir: string, files: readonly TextFile[], sheetRel: string): void {
  const config = files.find((file) => /^astro\.config\.(mjs|ts|js)$/.test(file.rel));
  if (!config || !config.text.includes('starlight(') || config.text.includes('customCss')) return;
  const at = config.text.indexOf('starlight(');
  const brace = config.text.indexOf('{', at);
  if (brace < 0) return;
  const next = `${config.text.slice(0, brace + 1)}\n      customCss: ['./${sheetRel}'],${config.text.slice(brace + 1)}`;
  writeText(dir, config.rel, next);
}

export function layerNewProjectStyles(dir: string): void {
  const files = listText(dir);
  const present = PAYLOADS.filter((rel) => files.some((file) => file.rel === rel));
  const kinds = new Map<string, PayloadKind>(present.map((rel) => [rel, payloadKind(files, rel)]));
  const direct = present.find((rel) => kinds.get(rel) === 'direct') ?? null;
  const host = findHost(files, direct);
  const hostRel = host.rel;
  const unloaded = present.filter((rel) => kinds.get(rel) === 'unloaded' && rel !== hostRel);
  const extras = unloaded.map((rel) => relativeImport(hostRel, rel));

  for (const file of files) {
    if (!file.rel.endsWith('.css') || isPayloadRel(file.rel)) continue;
    if (host.kind === 'css' && host.rel === file.rel) continue;
    const next = layerStylesheetText(file.text, [], 'shared');
    if (next != null) writeText(dir, file.rel, next);
  }

  for (const file of files) {
    if (!file.rel.endsWith('.astro')) continue;
    if (host.kind === 'inject' && host.rel === file.rel) continue;
    const extra = host.kind === 'style' && host.rel === file.rel ? extras : [];
    const next = layerAstroSource(file.text, extra);
    if (next !== file.text) writeText(dir, file.rel, next);
  }

  if (host.kind === 'css') {
    const file = files.find((item) => item.rel === host.rel);
    const source = file?.text ?? '';
    const next = layerStylesheetText(source, extras, host.loose);
    if (next != null) writeText(dir, host.rel, next);
  } else if (host.kind === 'inject') {
    const file = files.find((item) => item.rel === host.rel);
    const css = layerStylesheetText('', extras, 'shared');
    if (file && css != null) {
      const block = `<style is:global>\n${css}</style>\n`;
      writeText(dir, host.rel, insertStyle(layerAstroSource(file.text, []), block));
    }
  } else if (host.kind === 'create') {
    const css = layerStylesheetText('', extras, 'shared');
    if (css != null) writeText(dir, host.rel, css);
    wireStarlight(dir, files, host.rel);
  }

  for (const rel of present) {
    if (kinds.get(rel) !== 'direct') continue;
    if (host.kind === 'css' && host.rel === rel) continue;
    const file = files.find((item) => item.rel === rel);
    if (!file) continue;
    const next = layerStylesheetText(file.text, [], 'framework');
    if (next != null) writeText(dir, rel, next);
  }
}

export async function commitDirtyLayers(dir: string): Promise<void> {
  if (!fs.existsSync(path.join(dir, '.git'))) return;
  const git = (args: string[]) =>
    execFileAsync('git', args, {
      cwd: dir,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
  try {
    const status = await git(['status', '--porcelain']);
    if (!status.stdout.trim()) return;
    await git(['add', '-A']);
    await git([
      '-c',
      'user.name=AtomCrafter',
      '-c',
      'user.email=noreply@atomcrafter.app',
      'commit',
      '-m',
      'Layer styles',
    ]);
  } catch {
    return;
  }
}
