// consumer: CmsPanel and its section views — pure grouping logic.
// Pure derivations behind the CMS panel: how loose collections group into
// top-level rows, and how WordPress collections become rows.

import type {
  CmsFile,
  ContentCollectionSummary,
  WpSourceEntry,
} from "../ipc/ipc";
import {
  labelize,
  type CmsCollection,
  type CmsFileInput,
} from "../schema/cmsSchema.js";

// The one group that is not a folder of files.
export const CONTENT_KEY = "\u0000content";
// The WordPress collections group.
export const WP_KEY = "\u0000wordpress";

/** Mirrors the main-process helper: 'self-storage' → 'selfStorage'. */
const restBaseToIdentifier = (restBase: string): string =>
  restBase.replace(/-([a-z0-9])/g, (_, c: string) =>
    (c as string).toUpperCase(),
  );

type CmsGroupKind = "file" | "folder";

interface CmsGroupBase {
  key: string;
  kind: CmsGroupKind;
  label: string;
  path: string;
}

export interface CmsGroup extends CmsGroupBase {
  items: CmsCollection[];
  current?: boolean;
  badge?: string | null;
}

interface CoveredPaths {
  files: string[];
  dirs: string[];
}

interface ContentLoaderInfo {
  kind?: string;
  file?: string;
  base?: string;
}

export type WpCollectionMeta = {
  name: string;
  label: string;
  sourceId: string;
  restBase: string;
};

export type WpRow = {
  key: string;
  label: string;
  collectionName: string;
  navigable: boolean;
  sourceId?: string;
  restBase?: string;
};

// Where a collection comes from, as one row in the top level of the panel: a
// source file when the data is an exported const (one file usually holds
// several), the folder otherwise.
export function groupOf(
  collection: Pick<CmsCollection, "dir" | "rel">,
): CmsGroupBase {
  const dir = collection.dir || "";
  const fromFile = collection.rel.includes("#");
  if (fromFile) {
    const base = dir.split("/").pop() || dir;
    return {
      key: dir,
      kind: "file",
      label: base.charAt(0).toUpperCase() + base.slice(1),
      path: `src/${dir}`,
    };
  }
  return {
    key: dir,
    kind: "folder",
    label: dir ? dir.split("/").pop() || "src" : "src",
    path: dir ? `src/${dir}` : "src",
  };
}

export function asCmsFileInput(file: CmsFile): CmsFileInput {
  return {
    rel: file.rel,
    name: typeof file.name === "string" ? file.name : file.rel,
    dir: typeof file.dir === "string" ? file.dir : undefined,
    error: typeof file.error === "string" ? file.error : null,
    data: file.data,
  };
}

export function asCoveredPaths(value: unknown): CoveredPaths {
  if (!value || typeof value !== "object") return { files: [], dirs: [] };
  const files = Reflect.get(value, "files");
  const dirs = Reflect.get(value, "dirs");
  return {
    files: Array.isArray(files)
      ? files.filter((f): f is string => typeof f === "string")
      : [],
    dirs: Array.isArray(dirs)
      ? dirs.filter((d): d is string => typeof d === "string")
      : [],
  };
}

export function contentLoader(loader: unknown): ContentLoaderInfo | null {
  if (!loader || typeof loader !== "object") return null;
  const kind = Reflect.get(loader, "kind");
  const file = Reflect.get(loader, "file");
  const base = Reflect.get(loader, "base");
  return {
    kind: typeof kind === "string" ? kind : undefined,
    file: typeof file === "string" ? file : undefined,
    base: typeof base === "string" ? base : undefined,
  };
}

// When the content system hasn't registered WP collections yet, fall back to building
// rows directly from sources.json. wp:init guarantees src/wordpress.ts exports
// `${restBase}Loader` for every configured content type, so these rows are navigable
// by their deterministic loader name — the content service catching up is a matter of
// milliseconds, not something the user should ever have to unblock manually.
export function buildWpRows(
  wpCollections: ContentCollectionSummary[],
  wpSources: WpSourceEntry[],
): WpRow[] {
  if (wpCollections.length > 0) {
    return wpCollections.map((c) => {
      // Prefer the human-readable label from sources.json over labelize(name),
      // which would leak the generated loader export name (e.g. "Posts Loader").
      const ctLabel =
        c.sourceId && c.restBase
          ? wpSources
              .find((s) => s.id === c.sourceId)
              ?.contentTypes.find((ct) => ct.restBase === c.restBase)?.label
          : undefined;
      return {
        key: c.name,
        label: ctLabel ?? labelize(c.name),
        collectionName: c.name,
        navigable: true,
        ...(c.sourceId ? { sourceId: c.sourceId } : {}),
        ...(c.restBase ? { restBase: c.restBase } : {}),
      };
    });
  }
  return wpSources
    .filter((s) => s.enabled !== false)
    .flatMap((s) =>
      s.contentTypes.map((ct) => ({
        key: `${s.id}:${ct.restBase}`,
        label: ct.label,
        collectionName: `${restBaseToIdentifier(ct.restBase)}Loader`,
        navigable: true,
        sourceId: s.id,
        restBase: ct.restBase,
      })),
    );
}

export function buildGroups(
  collections: CmsCollection[],
  currentFile: string | null | undefined,
): CmsGroup[] {
  const groups: CmsGroup[] = [];
  for (const c of collections) {
    const g = groupOf(c);
    // Every .astro file has some data in its frontmatter, and listing all of
    // them would bury the project's actual content files. Only the one being
    // edited is shown — its data is the data you're looking at on the canvas.
    if (g.key.toLowerCase().endsWith(".astro") && g.key !== currentFile)
      continue;
    let group = groups.find((x) => x.key === g.key);
    if (!group) groups.push((group = { ...g, items: [] }));
    group.items.push(c);
  }
  // The file being edited comes first and says so — its own frontmatter data
  // is the content you're most likely here for.
  for (const g of groups) {
    g.current = !!currentFile && g.key === currentFile;
    g.badge = g.current
      ? g.key.startsWith("pages/")
        ? "this page"
        : "open"
      : null;
  }
  groups.sort((a, b) => (a.current === b.current ? 0 : a.current ? -1 : 1));
  return groups;
}
