// Finds every project file that imports a given component, for project-wide
// prop renames (#274). Pure read: walks the filesystem and returns source
// text + the local names each consumer binds the component to — it does not
// parse templates or rewrite anything (that's propertyRename.ts).
//
// Import resolution reuses the same alias/binding helpers componentUsage.js
// already uses for the "used in" list, so a consumer found here is a consumer
// the palette already agrees exists.

import fs from 'node:fs';
import path from 'node:path';
import { err, ok, type Result } from '../shared/result.ts';
// cmsRefs.js is CommonJS; TS interops with it the same way
// componentPropertiesIpc.ts does with assertInProject.js.
import { aliasMap, boundNames, resolveSpec } from './content/cmsRefs.js';

/** Extensions whose consumer usage can be rewritten automatically — Astro's
 *  own template syntax, which @astrojs/compiler can parse. */
const REWRITABLE_EXT = new Set(['.astro', '.mdx']);
/** Every extension a project-wide rename has to at least notice an import
 *  in, so a consumer this can't safely rewrite is reported rather than
 *  silently skipped. */
const WALKED_EXT = new Set([
  '.astro', '.mdx', '.ts', '.tsx', '.jsx', '.js', '.svelte', '.vue',
]);

export interface PropertyConsumer {
  /** Project-relative, posix-separated path. */
  rel: string;
  /** Absolute path. */
  file: string;
  source: string;
  /** Local names this file binds the component to (usually one, but a file
   *  can import the same component under more than one name). */
  names: string[];
}

const IMPORT_RE = /^[ \t]*import\s+([^;'"]*?)\s+from\s*['"]([^'"]+)['"]/gm;
const REEXPORT_RE = /^[ \t]*export\s+(?:\*|\{[^}]*\})\s*from\s*['"]([^'"]+)['"]/gm;
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

const toPosix = (p: string) => p.split(path.sep).join('/');

function walkFiles(dir: string, out: string[] = []): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else if (WALKED_EXT.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

/** Every `import … from '<spec>'` in `source` that resolves to `target`. */
function matchingImports(
  source: string,
  file: string,
  target: string,
  aliases: ReturnType<typeof aliasMap>
): { clause: string; spec: string }[] {
  const out: { clause: string; spec: string }[] = [];
  IMPORT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = IMPORT_RE.exec(source)) !== null) {
    const clause = m[1];
    const spec = m[2];
    // Skip a match whose capture is missing rather than storing undefined.
    if (clause === undefined || spec === undefined) continue;
    const candidates = new Set<string>();
    for (const base of resolveSpec(spec, file, aliases)) {
      candidates.add(path.resolve(base));
      if (!/\.[a-z]+$/i.test(base)) candidates.add(path.resolve(`${base}.astro`));
    }
    if (candidates.has(target)) out.push({ clause, spec });
  }
  return out;
}

function specsResolveToTarget(
  regex: RegExp,
  source: string,
  file: string,
  target: string,
  aliases: ReturnType<typeof aliasMap>
): boolean {
  regex.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(source)) !== null) {
    const spec = m[1];
    if (spec === undefined) continue;
    for (const base of resolveSpec(spec, file, aliases)) {
      const abs = path.resolve(base);
      if (abs === target || `${abs}.astro` === target) return true;
    }
  }
  return false;
}

/** The template body — everything after the closing frontmatter fence, or
 *  the whole file when there's none. Mirrors componentUsage.js's split. */
function templateBody(source: string): string {
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n?/.exec(source);
  return match ? source.slice(match[0].length) : source;
}

function frontmatterOf(source: string): string {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source);
  return match?.[1] ?? '';
}

/** True when a bound name is referenced in the frontmatter script outside of
 *  its own import line — used as a value, not as a template tag. Renaming
 *  those call sites needs a TS rewrite this feature doesn't attempt yet. */
function usedInFrontmatterJs(source: string, names: string[]): boolean {
  const fm = frontmatterOf(source).replace(IMPORT_RE, '');
  return names.some((name) => new RegExp(`(^|[^\\w$])${name}([^\\w$]|$)`).test(fm));
}

export interface ReadPropertyConsumersArgs {
  projectPath: string;
  file: string;
}

/** Reads every consumer of the component at `file`, or an error naming the
 *  first file this rename can't proceed against. Never writes anything. */
export function readPropertyConsumers({
  projectPath,
  file,
}: ReadPropertyConsumersArgs): Result<PropertyConsumer[]> {
  const target = path.resolve(projectPath, file);
  const aliases = aliasMap(projectPath);
  const src = path.join(projectPath, 'src');

  const consumers: PropertyConsumer[] = [];

  for (const abs of walkFiles(src)) {
    if (path.resolve(abs) === target) continue;
    let source: string;
    try {
      source = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    const rel = toPosix(path.relative(projectPath, abs));
    const ext = path.extname(abs).toLowerCase();

    const imports = matchingImports(source, abs, target, aliases);
    const reexports = specsResolveToTarget(REEXPORT_RE, source, abs, target, aliases);
    const dynamic = specsResolveToTarget(DYNAMIC_IMPORT_RE, source, abs, target, aliases);

    if (reexports) {
      return err({
        code: 'reexport',
        message: `${rel} re-exports this component. Update that re-export manually first.`,
      });
    }
    if (dynamic) {
      return err({
        code: 'dynamic-import',
        message: `${rel} imports this component dynamically. Update it manually first.`,
      });
    }
    if (!imports.length) continue;

    const names = [...new Set(imports.flatMap((i) => boundNames(i.clause)))];
    if (!names.length) continue;

    if (!REWRITABLE_EXT.has(ext)) {
      return err({
        code: 'unsupported',
        message: `${rel} uses this component in a file type this rename can't rewrite. Update it manually first.`,
      });
    }
    if (usedInFrontmatterJs(source, names)) {
      return err({
        code: 'frontmatter-usage',
        message: `${rel} uses this component from its frontmatter script, not just its template. Update it manually first.`,
      });
    }

    consumers.push({ rel, file: abs, source, names });
  }

  return ok(consumers);
}

export { templateBody };
