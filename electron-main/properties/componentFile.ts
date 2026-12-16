// Making a component file out of a piece of a page.
//
// The markup MOVES — the page keeps `<Card />` where the element was — so what
// lands in the new file has to be everything that piece needed to render. Two
// things travel with it:
//
//   the nodes themselves, serialized exactly as the page writes them, and
//   the imports it was leaning on the page to have made.
//
// The second is the one that's easy to forget: an extracted card holding a
// <Button> renders an error, not a button, unless Button comes with it. And an
// import that came along can't simply be copied — a relative path is relative
// to the file it was written in, and the new file is somewhere else.

import fs from 'node:fs';
import path from 'node:path';
import { serializePage, serializeNodes } from '../../engine/astro/print.ts';
import type { PageImport } from '../../shared/domain/pageModel.ts';
import type { Node } from '../../shared/domain/pageNode.ts';

const toPosix = (p: string): string => p.split(path.sep).join('/');

// A component's name is a filename, an import and a tag all at once — and the
// capital is load-bearing: Astro reads a lowercase tag as an HTML element, so
// `<card />` renders a literal <card> and the component never appears.
const VALID_NAME = /^[A-Z][A-Za-z0-9]*$/;

// '' is the root. A segment is [A-Za-z0-9][A-Za-z0-9._-]*. '.', '..', an empty
// segment, a leading slash, and a backslash are refused.
const FOLDER_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function parseComponentFolder(raw: string): string {
  if (raw.includes('\\')) throw new Error('Invalid folder.');
  const folder = raw.trim();
  if (folder === '') return '';
  if (folder.startsWith('/')) throw new Error('Invalid folder.');
  const segments = folder.split('/');
  if (segments.some((segment) => !FOLDER_SEGMENT.test(segment))) {
    throw new Error('Invalid folder.');
  }
  return segments.join('/');
}

function componentDir(componentsDir: string, folder: string): string {
  const segments = folder.split('/').filter(Boolean);
  return segments.length ? path.join(componentsDir, ...segments) : componentsDir;
}

function astroBasenameClash(dir: string, name: string): string | null {
  if (!fs.existsSync(dir)) return null;
  const want = `${name.toLowerCase()}.astro`;
  const walk = (d: string): string | null => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const hit = walk(path.join(d, entry.name));
        if (hit) return hit;
      } else if (entry.name.toLowerCase() === want) {
        return entry.name;
      }
    }
    return null;
  };
  return walk(dir);
}

// The style and script blocks every new component starts with, so the first
// edit is typing rather than adding them.
const STARTER_BLOCKS = '<style>\n</style>\n\n<script>\n</script>\n';

/**
 * The file to write for a new component, as `{ path, rel, text }`. Throws when
 * the name can't be used — nothing is written here; the caller does that, so
 * every write to the project stays in one place.
 */
export type ComponentFileOpts = {
  projectPath: string;
  pagePath: string;
  name: string;
  nodes?: Node[];
  imports?: PageImport[];
  props?: string[];
  blank?: boolean;
  /** Posix path under src/components. '' and omitted both mean the root. */
  folder?: string;
};

export type ComponentFileResult = {
  path: string;
  rel: string;
  text: string;
};

export function componentFile({ projectPath, pagePath, name, nodes, imports = [], props = [], blank = false, folder = '' }: ComponentFileOpts): ComponentFileResult {
  if (!VALID_NAME.test(String(name || ''))) {
    throw new Error('A component name has to be a word starting with a capital letter.');
  }
  if (!blank && (!Array.isArray(nodes) || nodes.length === 0)) {
    throw new Error('Nothing to make a component from.');
  }

  const destFolder = parseComponentFolder(folder);
  const componentsDir = path.join(projectPath, 'src', 'components');
  const targetDir = componentDir(componentsDir, destFolder);
  const target = path.join(targetDir, `${name}.astro`);
  // Case-insensitively, across every folder: on a Mac, Card.astro and
  // card.astro are the same file, and two folders must not both gain one.
  const clash = astroBasenameClash(componentsDir, name);
  if (clash) {
    throw new Error(`There's already a component called ${path.basename(clash, '.astro')}.`);
  }

  // A new component from nothing: a div to put things in, and the style and
  // script blocks it will want, so the first edit is typing rather than adding.
  if (blank) {
    const text = `---\nconst { class: className } = Astro.props;\n---\n<div class={className}></div>\n\n${STARTER_BLOCKS}`;
    return { path: target, rel: toPosix(path.relative(projectPath, target)), text };
  }

  // Which of the page's imports this piece actually uses. Matched against the
  // serialized markup rather than the node kinds, so a name used inside an
  // expression (`{items.map(…)}`, `<Fragment set:html={raw} />`) counts too.
  const markup = serializeNodes(nodes ?? []);
  const used = imports.filter(
    (imp: PageImport) =>
      !!imp.name && new RegExp(`(^|[^A-Za-z0-9_$])${imp.name}([^A-Za-z0-9_$]|$)`).test(markup)
  );

  // `@/components/Button.astro` and bare package names mean the same thing from
  // any file and travel untouched. A relative path was written from the page's
  // folder and has to be re-aimed from the file we're about to write.
  const pageDir = path.dirname(pagePath);
  const moved = used.map((imp: PageImport): PageImport => {
    const spec = String(imp.path || '');
    if (!spec.startsWith('.')) return { ...imp };
    const rel = toPosix(path.relative(targetDir, path.resolve(pageDir, spec)));
    return { ...imp, path: rel.startsWith('.') ? rel : './' + rel };
  });

  // The values the piece was reading from the page, now read from its props
  // instead. Astro's own convention, and the one the props panel reads back:
  // a destructure off Astro.props IS the component's interface.
  const names = props.filter((p: string) => /^[A-Za-z_$][\w$]*$/.test(String(p || '')));
  const extraFrontmatter = names.length ? `const { ${names.join(', ')} } = Astro.props;` : '';

  const body = serializePage({
    imports: moved,
    extraFrontmatter,
    nodes: nodes ?? [],
    // No imports and no props, no `---` block: a component that needs no
    // frontmatter shouldn't be handed an empty one.
    hadFrontmatter: moved.length > 0 || names.length > 0,
  });

  const text = `${body.replace(/\n*$/, '\n')}\n${STARTER_BLOCKS}`;
  return { path: target, rel: toPosix(path.relative(projectPath, target)), text };
}

