// WP project scaffolder — pure function: given URL, content types, and
// published pages → returns a map of relative file paths to file content.
//
// No IPC, no network, no side effects. The IPC handler (wp.ts) calls
// scaffoldProject() for the base Astro files, then calls this for the WP
// layer, then writes everything to disk.

import { generateLoader, restBaseToIdentifier } from './wpLoaderGenerator.ts';
import type { WpContentTypeRef } from '../../shared/ipcContracts.ts';
import type { PageNode } from './wpRestClient.ts';

export interface WpScaffoldOptions {
  name: string;
  url: string;
  contentTypes: WpContentTypeRef[];
  pages: PageNode[];
}

// Markers used to let the app locate and update the WP block later.
const WP_MARKER_BEGIN = '// @atomcrafter:wp-begin';
const WP_MARKER_END = '// @atomcrafter:wp-end';

function sourcesJson(url: string, contentTypes: WpContentTypeRef[], id: string, pages: PageNode[]): string {
  const hostname = (() => {
    try { return new URL(url).hostname; } catch { return url; }
  })();
  return JSON.stringify(
    {
      version: 1,
      sources: [
        {
          id,
          type: 'wordpress',
          url,
          label: hostname,
          enabled: true,
          contentTypes,
          pages,
        },
      ],
    },
    null,
    2,
  ) + '\n';
}

function contentConfigTs(): string {
  // The stable `collections` export must sit OUTSIDE the WP marker block.
  // addWpImportBlock strips the block on every wp:init run, then checks
  // the remaining file for a `collections` export to decide the strategy.
  // If the export is inside the block it disappears on strip, causing
  // addWpImportBlock to fall back to `export * from './wordpress'` which
  // the content system's describe() cannot introspect (it reads mod.collections).
  return `export const collections = {};\n${WP_MARKER_BEGIN}\nimport * as _wp from './wordpress';\nObject.assign(collections, _wp);\n${WP_MARKER_END}\n`;
}

// ── Astro page stubs ──────────────────────────────────────────────────────────

function catchAllPage(): string {
  return `---
// Create a specific file (e.g. src/pages/about.astro) to give a page its own
// design — Astro will prefer it over this catch-all.
import { getEntry } from 'astro:content';

const { slug } = Astro.params;
const page = await getEntry('pagesLoader', slug as string);
if (!page) return Astro.redirect('/404');
---
<html lang="en">
  <head><title>{page.data.title}</title></head>
  <body><main set:html={page.data.content} /></body>
</html>
`;
}

function individualPageStub(slug: string): string {
  return `---
import { getEntry } from 'astro:content';

const page = await getEntry('pagesLoader', '${slug}');
if (!page) return Astro.redirect('/404');
---
<html lang="en">
  <head><title>{page.data.title}</title></head>
  <body><main set:html={page.data.content} /></body>
</html>
`;
}

function postsArchive(): string {
  return `---
import { getCollection } from 'astro:content';

const posts = await getCollection('postsLoader');
---
<html lang="en">
  <head><title>Posts</title></head>
  <body>
    <ul>
      {posts.map((post) => (
        <li><a href={\`/posts/\${post.id}\`}>{post.data.title}</a></li>
      ))}
    </ul>
  </body>
</html>
`;
}

function postsDetail(): string {
  return `---
// Change [slug] to [...slug] to support nested WordPress permalink structures.
import { getCollection, getEntry } from 'astro:content';

export async function getStaticPaths() {
  const posts = await getCollection('postsLoader');
  return posts.map((post) => ({ params: { slug: post.id } }));
}

const { slug } = Astro.params;
const post = await getEntry('postsLoader', slug!);
if (!post) return Astro.redirect('/404');
---
<html lang="en">
  <head><title>{post.data.title}</title></head>
  <body><article set:html={post.data.content} /></body>
</html>
`;
}

function cptArchive(restBase: string): string {
  const ident = restBaseToIdentifier(restBase);
  return `---
import { getCollection } from 'astro:content';

const items = await getCollection('${ident}Loader');
---
<html lang="en">
  <head><title>${ident}</title></head>
  <body>
    <ul>
      {items.map((item) => (
        <li><a href={\`/${restBase}/\${item.id}\`}>{item.data.title}</a></li>
      ))}
    </ul>
  </body>
</html>
`;
}

function cptDetail(restBase: string): string {
  const ident = restBaseToIdentifier(restBase);
  return `---
import { getCollection, getEntry } from 'astro:content';

export async function getStaticPaths() {
  const items = await getCollection('${ident}Loader');
  return items.map((item) => ({ params: { slug: item.id } }));
}

const { slug } = Astro.params;
const slugStr = Array.isArray(slug) ? slug.join('/') : slug!;
const item = await getEntry('${ident}Loader', slugStr);
if (!item) return Astro.redirect('/404');
---
<html lang="en">
  <head><title>{item.data.title}</title></head>
  <body><article set:html={item.data.content} /></body>
</html>
`;
}

// ── Main export ───────────────────────────────────────────────────────────────

/**
 * Returns a map of relative file paths → file content for the WordPress-specific
 * layer of a new project. The caller writes these after the base Astro scaffold.
 */
export function generateWpProjectFiles(opts: WpScaffoldOptions): Record<string, string> {
  const { url, contentTypes, pages } = opts;
  const id = `wp-${Date.now()}`;

  // Use a type-safe path separator that always produces forward slashes.
  const posix = (parts: string[]): string => parts.join('/');

  const files: Record<string, string> = {};

  // ── Core WP files ─────────────────────────────────────────────────────────

  files[posix(['.atomcrafter', 'sources.json'])] = sourcesJson(url, contentTypes, id, pages);

  // The SourceEntry type in sourcesJson.ts mirrors WpContentTypeRef exactly.
  const loaderEntry = {
    id,
    type: 'wordpress' as const,
    url,
    contentTypes,
    label: (() => { try { return new URL(url).hostname; } catch { return url; } })(),
    enabled: true,
  };
  files[posix(['src', 'wordpress.ts'])] = generateLoader(loaderEntry);

  files[posix(['src', 'content.config.ts'])] = contentConfigTs();

  // ── Catch-all page ────────────────────────────────────────────────────────

  files[posix(['src', 'pages', '[...slug].astro'])] = catchAllPage();

  // ── Individual WP page stubs (up to 20, driven by tree) ──────────────────

  /** Walk the page tree depth-first, collecting full slug paths. */
  function collectPaths(nodes: PageNode[], prefix = ''): string[] {
    const paths: string[] = [];
    for (const node of nodes) {
      const fullPath = prefix ? `${prefix}/${node.slug}` : node.slug;
      paths.push(fullPath);
      if (node.children.length > 0) {
        paths.push(...collectPaths(node.children, fullPath));
      }
    }
    return paths;
  }

  const PAGE_STUB_CAP = 20;
  const pagePaths = collectPaths(pages).slice(0, PAGE_STUB_CAP);

  for (const stripped of pagePaths) {
    if (!stripped) continue;
    // Build the Astro file path: src/pages/{full/path}.astro
    const segments = stripped.split('/');
    const filePath = posix(['src', 'pages', ...segments.slice(0, -1), `${segments[segments.length - 1]!}.astro`]);
    // Skip if a catch-all or dynamic segment would collide
    if (filePath === posix(['src', 'pages', '[...slug].astro'])) continue;
    files[filePath] = individualPageStub(stripped);
  }

  // ── CPT stubs for each selected content type ─────────────────────────────

  for (const ct of contentTypes) {
    if (ct.restBase === 'posts') {
      files[posix(['src', 'pages', 'posts', 'index.astro'])] = postsArchive();
      files[posix(['src', 'pages', 'posts', '[slug].astro'])] = postsDetail();
    } else {
      files[posix(['src', 'pages', ct.restBase, 'index.astro'])] = cptArchive(ct.restBase);
      files[posix(['src', 'pages', ct.restBase, '[...slug].astro'])] = cptDetail(ct.restBase);
    }
  }

  return files;
}
