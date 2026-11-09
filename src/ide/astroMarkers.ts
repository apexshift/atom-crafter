// consumer: IDE Monaco astro diagnostics (#605) — shadow TS model for frontmatter analysis.
// The TS worker cannot analyse `.astro` models; we extract the frontmatter, mirror it
// into a synthetic `.ts` model, and remap resulting markers back to real line numbers.

import type * as Monaco from 'monaco-editor';
import type { ImportAliases } from './importLinks.ts';

const OWNER = 'astro-frontmatter';

// Opening fence occupies real line 1; frontmatter starts at real line 2.
const FRONTMATTER_LINE_OFFSET = 1;

const ASTRO_SHIM_URI = 'file:///astro-shims.d.ts';

// Monaco's .d.ts enums stop at ScriptTarget.ES2020 and ModuleResolutionKind.NodeJs,
// but its worker runs TypeScript 5.9, which reads these values as ES2022 and
// Bundler. Typed `number` (not a literal) so they assign to the stale enums
// without a cast.
const TS_SCRIPT_TARGET_ES2022: number = 9;
const TS_MODULE_RESOLUTION_BUNDLER: number = 100;

// Track which Monaco instances have already had shims installed.
const shimmedInstances = new WeakSet<object>();

/**
 * Configure Monaco's TypeScript language service for Astro frontmatter analysis.
 * Called once per Monaco instance for shims; called on every attach for compiler
 * options so that path-alias changes propagate without a full remount.
 */
export function configureAstroTypeScript(
  monaco: typeof Monaco,
  importAliases: ImportAliases | null,
): void {
  const tsDefaults = monaco.typescript.typescriptDefaults;

  // Compiler options appropriate for Astro frontmatter:
  //   - ESNext module + ES2022 target: enables top-level await in frontmatter
  //   - Bundler moduleResolution: matches Astro/Vite's resolver
  const existing = tsDefaults.getCompilerOptions();
  tsDefaults.setCompilerOptions({
    ...existing,
    module: monaco.typescript.ModuleKind.ESNext,
    target: TS_SCRIPT_TARGET_ES2022,
    moduleResolution: TS_MODULE_RESOLUTION_BUNDLER,
    ...(importAliases ? { baseUrl: '.', paths: importAliases.paths } : {}),
  });

  // Add shims once per Monaco instance (addExtraLib with the same URI replaces).
  if (!shimmedInstances.has(monaco)) {
    shimmedInstances.add(monaco);
    tsDefaults.addExtraLib(
      `// Astro ambient declarations for the shadow frontmatter model.
// Lets the TS worker treat .astro component imports and astro: virtual
// modules as valid, with enough type information to be useful.

declare module '*.astro' {
  interface Props {}
  const component: (props: Props) => unknown;
  export default component;
}

declare module 'astro:content' {
  export type CollectionEntry<C extends string = string> = {
    id: string;
    slug: string;
    collection: C;
    /** Field values from the collection's schema. Record allows property access
     *  without errors; real projects get precise types via \`z.infer\`. */
    data: Record<string, unknown>;
    body: string;
    render(): Promise<{ Content: unknown; headings: { depth: number; slug: string; text: string }[] }>;
  };
  export function getCollection<C extends string>(
    collection: C,
    filter?: (entry: CollectionEntry<C>) => boolean,
  ): Promise<CollectionEntry<C>[]>;
  export function getEntry<C extends string>(
    collection: C,
    id: string,
  ): Promise<CollectionEntry<C> | undefined>;
  export function getEntryBySlug<C extends string>(
    collection: C,
    slug: string,
  ): Promise<CollectionEntry<C> | undefined>;
  export function reference<C extends string>(collection: C): { collection: C };
  export function defineCollection(config: { schema?: unknown }): { schema?: unknown };
}

declare module 'astro:assets' {
  export interface ImageMetadata {
    src: string;
    width: number;
    height: number;
    format: string;
  }
  export function getImage(options: { src: ImageMetadata | string; [key: string]: unknown }): Promise<{ src: string; attributes: Record<string, unknown> }>;
  export const Image: unknown;
  export const Picture: unknown;
}

declare module 'astro:transitions' {
  export const ViewTransitions: unknown;
  export const fade: unknown;
  export const slide: unknown;
  export const navigate: unknown;
}

declare module 'astro:middleware' {
  export function defineMiddleware(fn: (context: unknown, next: () => Promise<Response>) => unknown): unknown;
  export function sequence(...handlers: unknown[]): unknown;
}

declare module 'astro:actions' {
  const actions: Record<string, unknown>;
  export = actions;
}

declare module 'astro:env' {
  const env: Record<string, string | undefined>;
  export = env;
}

declare module 'astro:i18n' {
  export function getRelativeLocaleUrl(locale: string, path?: string): string;
  export function getAbsoluteLocaleUrl(locale: string, path?: string): string;
}`,
      ASTRO_SHIM_URI,
    );
  }
}

function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return (h >>> 0).toString(16);
}

/** Deterministic shadow URI for a real astro model path — uses a hash to avoid collisions. */
export function shadowUriFor(monaco: typeof Monaco, realPath: string): Monaco.Uri {
  return monaco.Uri.parse(`file:///shadow/${djb2(realPath)}.ts`);
}

/** Frontmatter content extracted from an Astro source, or null if no valid fences. */
export function extractFrontmatter(source: string): string | null {
  const lines = source.split('\n');
  if (lines[0]?.trim() !== '---') return null;
  const closeIdx = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (closeIdx < 0) return null;
  return lines.slice(1, closeIdx).join('\n');
}

/**
 * Extract the locally-bound names from all import declarations and top-level
 * variable declarations in a frontmatter block.
 *
 * These names are appended to a synthetic `void [...]` expression so the TS
 * language service sees them as "used". The language service always reports
 * TS6133 for unreferenced symbols in IDE mode regardless of `noUnusedLocals`;
 * the only real fix is to genuinely reference them.
 */
export function extractDeclaredNames(frontmatter: string): string[] {
  const names = new Set<string>();

  for (const line of frontmatter.split('\n')) {
    const t = line.trim();

    // Skip type-only imports — they have no runtime value binding
    if (/^import\s+type\b/.test(t)) continue;

    if (/^import\b/.test(t)) {
      // import X from '...'   or   import X, { Y } from '...'
      const def = /^import\s+(\w+)\s*(?:,\s*\{|\s+from)/.exec(t);
      if (def?.[1]) names.add(def[1]);

      // import * as X from '...'
      const ns = /^import\s+\*\s+as\s+(\w+)\s+from/.exec(t);
      if (ns?.[1]) names.add(ns[1]);

      // import { X, Y as Z } from '...'   (also handles default + named combo)
      const block = /\{([^}]+)\}/.exec(t);
      if (block?.[1]) {
        for (const spec of block[1].split(',')) {
          // "Y as Z" → local name is Z;  "X" → local name is X
          const parts = spec.trim().split(/\s+as\s+/);
          const local = (parts.length > 1 ? parts[1] : parts[0])?.trim();
          if (local && /^\w+$/.test(local)) names.add(local);
        }
      }
    }

    // const/let/var X = ...  or  const X: T = ...  (simple, non-destructuring)
    const varDecl = /^(?:const|let|var)\s+(\w+)\s*(?:=|:)/.exec(t);
    if (varDecl?.[1]) names.add(varDecl[1]);
  }

  return [...names];
}

/**
 * Build the full content for the shadow TypeScript model.
 * Appends a synthetic `void [name, ...]` expression so the TS worker sees all
 * imported components and declared variables as genuinely "used".
 */
export function buildShadowContent(frontmatter: string): string {
  const names = extractDeclaredNames(frontmatter);
  if (names.length === 0) return frontmatter;
  // The emitted ignore directive guards the synthetic void line against
  // edge-case errors when the .astro / astro: shim types meet the array
  // literal. It must be an ignore, not an expect-error: the line is usually
  // clean, and an unused expect-error would surface as a marker of its own.
  return `${frontmatter}\n// @ts-ignore\nvoid [${names.join(', ')}];`;
}

/**
 * Attach frontmatter diagnostics to an Astro model.
 * Creates a shadow TypeScript model, keeps it in sync with the frontmatter, and
 * remaps markers from shadow space back to real file line numbers.
 * Dispose the returned disposable when the model is no longer active.
 */
export function attachAstroMarkers(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
  importAliases?: ImportAliases | null,
): Monaco.IDisposable {
  configureAstroTypeScript(monaco, importAliases ?? null);

  const shadowUri = shadowUriFor(monaco, model.uri.path);

  // Dispose any stale shadow model at this URI (re-open of same path).
  monaco.editor.getModel(shadowUri)?.dispose();

  const shadowModel = monaco.editor.createModel(
    buildShadowContent(extractFrontmatter(model.getValue()) ?? ''),
    'typescript',
    shadowUri,
  );

  function syncFrontmatter(): void {
    const next = buildShadowContent(extractFrontmatter(model.getValue()) ?? '');
    if (shadowModel.getValue() !== next) {
      // Clear stale markers immediately so the panel doesn't show outdated errors
      // while waiting for the TS worker to re-analyse the updated shadow model.
      monaco.editor.setModelMarkers(model, OWNER, []);
      shadowModel.setValue(next);
    }
  }

  function remapMarkers(): void {
    const shadowMarkers = monaco.editor.getModelMarkers({ resource: shadowUri });
    const remapped = shadowMarkers.map((m) => ({
      ...m,
      startLineNumber: m.startLineNumber + FRONTMATTER_LINE_OFFSET,
      endLineNumber: m.endLineNumber + FRONTMATTER_LINE_OFFSET,
    }));
    monaco.editor.setModelMarkers(model, OWNER, remapped);
  }

  const subContent = model.onDidChangeContent(syncFrontmatter);

  const subMarkers = monaco.editor.onDidChangeMarkers((uris) => {
    if (uris.some((u) => u.toString() === shadowUri.toString())) remapMarkers();
  });

  return {
    dispose() {
      subContent.dispose();
      subMarkers.dispose();
      monaco.editor.setModelMarkers(model, OWNER, []);
      shadowModel.dispose();
    },
  };
}
