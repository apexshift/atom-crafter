// How pages are listed, everywhere they're listed: the Pages panel, its search
// results, and the switcher in the title bar. `index` is the folder's own page
// so it leads; a name starting with a digit is a status page or a numbered
// draft (404, 500, 2024-recap) and belongs at the end rather than jumping the
// queue alphabetically. Everything else sits between, natural-sorted so
// page-2 comes before page-10.
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function pageRank(name: unknown): 0 | 1 | 2 {
  const base = String(name || '').replace(/\.(astro|mdx?)$/i, '');
  if (/^index$/i.test(base)) return 0;
  if (/^\d/.test(base)) return 2;
  return 1;
}

export function comparePageNames(a: unknown, b: unknown): number {
  const an = String(a || '').replace(/\.(astro|mdx?)$/i, '');
  const bn = String(b || '').replace(/\.(astro|mdx?)$/i, '');
  return pageRank(an) - pageRank(bn) || collator.compare(an, bn);
}

// Whether a page comes before the folders at its level rather than after
// them. `index.astro` is not a page inside the folder — it IS the folder:
// /about is that page and /about/story is a page beneath it, and the site's
// home page is the one at the root. Listed after the folders, as everything
// used to be, a site's front door sat underneath every other page on the
// site, which is the one place nobody looks for it.
export function leadsFolders(name: unknown): boolean {
  return pageRank(name) === 0;
}

function leafName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] ?? name;
}

/**
 * Page order inside one folder. Names listed in `order` stay in that sequence,
 * including an index page the user dragged. Names the list does not mention
 * keep `comparePageNames` and follow the listed ones. An empty list is today's sort.
 */
export function applyPageOrder<T extends { name: string }>(pages: readonly T[], order: readonly string[]): T[] {
  const byName = new Map<string, T>();
  for (const page of pages) {
    if (!byName.has(page.name)) byName.set(page.name, page);
  }
  const listed: T[] = [];
  const seen = new Set<string>();
  for (const name of order) {
    const page = byName.get(name);
    if (!page || seen.has(name)) continue;
    seen.add(name);
    listed.push(page);
  }
  const rest = pages.filter((page) => !seen.has(page.name));
  rest.sort((a, b) => comparePageNames(leafName(a.name), leafName(b.name)));
  if (listed.length === 0) return rest;
  return [...listed, ...rest];
}

/** Replace this folder's names in the global order. Every other name keeps its place. */
export function splicePageOrder(order: readonly string[], nextFolder: readonly string[]): string[] {
  const folder = new Set(nextFolder);
  const next: string[] = [];
  let placed = false;
  for (const name of order) {
    if (!folder.has(name)) {
      next.push(name);
      continue;
    }
    if (!placed) {
      next.push(...nextFolder);
      placed = true;
    }
  }
  if (!placed) next.push(...nextFolder);
  return next;
}

// A route with a bracketed segment — `[id].astro`, `[...slug].astro`, or a
// page under a `[lang]/` folder — isn't a page someone wrote one of: Astro
// generates it once per entry from a collection. Listed with the collection
// icon and colour instead of the plain page one, so a folder of authored
// pages and a folder of generated ones read differently at a glance.
export function isCollectionRoute(name: unknown): boolean {
  return /\[[^\]]*\]/.test(String(name || ''));
}
