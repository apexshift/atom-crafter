import React, {
  useCallback,
  useEffect,
  useState,
  type KeyboardEvent,
} from "react";
import { usePanelViewHead } from "../ui/Panel.tsx";
import {
  ipc,
  type CmsFile,
  type ContentCollectionSummary,
  type ContentCollectionsResult,
  type WpSourceEntry,
} from "../ipc/ipc";
import {
  CmsIcon,
  PlusIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  GearIcon,
  FolderDefaultIcon,
  CollectionIcon,
  HideIcon,
} from "../icons/index.ts";
import {
  collectionOf,
  labelize,
  type CmsCollection,
  type CmsFileInput,
} from "../schema/cmsSchema.js";
import type { ShowToast } from "../page/usePageModel.ts";

// The one group that is not a folder of files.
const CONTENT_KEY = "\u0000content";

/** Mirrors the main-process helper: 'self-storage' → 'selfStorage'. */
const restBaseToIdentifier = (restBase: string): string =>
  restBase.replace(/-([a-z0-9])/g, (_, c: string) =>
    (c as string).toUpperCase(),
  );
// The WordPress collections group.
const WP_KEY = "\u0000wordpress";

type CmsGroupKind = "file" | "folder";

interface CmsGroupBase {
  key: string;
  kind: CmsGroupKind;
  label: string;
  path: string;
}

interface CmsGroup extends CmsGroupBase {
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

// Where a collection comes from, as one row in the top level of the panel: a
// source file when the data is an exported const (one file usually holds
// several), the folder otherwise.
function groupOf(collection: Pick<CmsCollection, "dir" | "rel">): CmsGroupBase {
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

function asCmsFileInput(file: CmsFile): CmsFileInput {
  return {
    rel: file.rel,
    name: typeof file.name === "string" ? file.name : file.rel,
    dir: typeof file.dir === "string" ? file.dir : undefined,
    error: typeof file.error === "string" ? file.error : null,
    data: file.data,
  };
}

function asCoveredPaths(value: unknown): CoveredPaths {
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

function contentLoader(loader: unknown): ContentLoaderInfo | null {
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

export type WpCollectionMeta = {
  name: string;
  label: string;
  sourceId: string;
  restBase: string;
};

export interface CmsPanelProps {
  project: { path: string };
  selectedRel: string | null | undefined;
  selectedContent: string | null | undefined;
  currentFile: string | null | undefined;
  refreshKey?: number | string | null;
  onSelect: (rel: string | null) => void;
  onSelectContent: (name: string | null) => void;
  onSelectWpCollection?: (meta: WpCollectionMeta | null) => void;
  onOpenSettings: (rel: string) => void;
  onOpenDataSources?: () => void;
  showToast: ShowToast;
}

// Left-rail panel: the files and folders under src/ that hold content, each
// opening onto the collections inside it. Picking a collection opens the
// editor over the canvas (see CmsView).
export default function CmsPanel({
  project,
  selectedRel,
  selectedContent,
  currentFile,
  refreshKey,
  onSelect,
  onSelectContent,
  onSelectWpCollection,
  onOpenSettings,
  onOpenDataSources,
  showToast,
}: CmsPanelProps) {
  const [files, setFiles] = useState<CmsFile[]>([]);
  // The collections the project's content config declares. They are a different
  // kind of thing from the JSON files below them — schema-checked, sometimes
  // read-only, spread over folders — so they get their own group rather than
  // being mixed in.
  const [content, setContent] = useState<ContentCollectionsResult>({
    collections: [],
    covered: null,
  });
  const [wpSources, setWpSources] = useState<WpSourceEntry[]>([]);
  const [creating, setCreating] = useState(false);
  // Which group is open; null is the list of groups.
  const [openKey, setOpenKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    // Two independent questions, asked independently. A project with no content
    // config, an older preload, a config that will not load — none of those are
    // reasons to show an empty panel to somebody whose src/ is full of JSON.
    const [filesResult, contentResult, wpResult] = await Promise.all([
      ipc.cms.list(project.path),
      ipc.content.collections(project.path),
      ipc.wordpress.readSources(),
    ]);
    setFiles(filesResult.ok ? filesResult.value?.files || [] : []);
    setContent(
      contentResult.ok && contentResult.value
        ? contentResult.value
        : { collections: [], covered: null },
    );
    if (wpResult.ok && wpResult.value) {
      const data = wpResult.value as { sources?: WpSourceEntry[] } | null;
      setWpSources(data?.sources ?? []);
    }
  }, [project.path]);

  // refreshKey bumps when the editor saves — our own writes don't come back
  // through the watcher, so the item counts would otherwise go stale.
  useEffect(() => {
    // Ensure content.config.ts has the WP import block before the first
    // collection fetch. wp:init emits cms:changed when it writes files,
    // which triggers a second refresh — but we still await it here so the
    // initial refresh sees up-to-date files rather than losing a race.
    const run = async () => {
      await ipc.wordpress.init();
      refresh();
    };
    run();
    const unsubCms = ipc.cms.onChanged(refresh);
    const unsubWp = ipc.wordpress.onChanged(refresh);
    return () => {
      unsubCms();
      unsubWp();
    };
  }, [refresh, refreshKey]);

  const act = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await fn();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      showToast(
        message.replace(
          /^Error invoking remote method '[^']+':\s*(Error:\s*)?/,
          "",
        ),
        "error",
      );
    }
  };

  // A file a content collection owns is edited through its schema, in the
  // other editor. Listing it here as well would offer a second way in, with
  // different rules and no validation.
  const covered = asCoveredPaths(content.covered);
  const ownedByContent = (rel: string) =>
    covered.files.includes(`src/${rel}`) ||
    covered.dirs.some((dir) => `src/${rel}`.startsWith(`${dir}/`));
  const collections = files
    .filter((f) => !ownedByContent(f.rel.split("#")[0]))
    .map((f) => collectionOf(asCmsFileInput(f)));
  const allContentCollections: ContentCollectionSummary[] =
    content.collections || [];
  const wpCollections = allContentCollections.filter(
    (c) => c.sourceType === "wordpress",
  );
  const contentCollections = allContentCollections.filter(
    (c) => c.sourceType !== "wordpress",
  );
  // The WordPress group is shown when there are WP collections or enabled sources with content types.
  const hasWpSources = wpSources.some(
    (s) => s.enabled !== false && s.contentTypes.length > 0,
  );
  const showWpGroup = wpCollections.length > 0 || hasWpSources;
  // When the content system hasn't registered WP collections yet, fall back to building
  // rows directly from sources.json. wp:init guarantees src/wordpress.ts exports
  // `${restBase}Loader` for every configured content type, so these rows are navigable
  // by their deterministic loader name — the content service catching up is a matter of
  // milliseconds, not something the user should ever have to unblock manually.
  type WpRow = {
    key: string;
    label: string;
    collectionName: string;
    navigable: boolean;
    sourceId?: string;
    restBase?: string;
  };
  const wpRows: WpRow[] =
    wpCollections.length > 0
      ? wpCollections.map((c) => {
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
        })
      : wpSources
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

  // Reopening the panel with a collection already open lands inside its
  // group rather than back at the top.
  useEffect(() => {
    if (!selectedRel || openKey !== null) return;
    const c = collections.find((x) => x.rel === selectedRel);
    if (c) setOpenKey(groupOf(c).key);
  }, [selectedRel, files]);

  const open = openKey === null ? null : groups.find((g) => g.key === openKey);

  const create = async (name: string) => {
    setCreating(false);
    if (!name.trim()) return;
    const res = await act(async () => {
      const r = await ipc.cms.create({ projectPath: project.path, name });
      if (!r.ok) throw new Error(r.error.message);
      return r.value;
    });
    await refresh(); // don't wait on the watcher to show what we just made
    if (res?.rel) {
      // Show it where it landed, not wherever we happened to be.
      setOpenKey(
        groupOf({
          rel: res.rel,
          dir: res.rel.split("/").slice(0, -1).join("/"),
        }).key,
      );
      onSelect(res.rel);
    }
  };

  usePanelViewHead(
    <div className="cms-crumb">
      {(open || openKey === CONTENT_KEY || openKey === WP_KEY) && (
        <button
          className="ghost"
          title="All collections"
          onClick={() => {
            setOpenKey(null);
            // Backing out of a group means nothing is being edited — drop
            // the collection too, so the panels don't keep showing the
            // last one as if it were still open.
            onSelect(null);
            onSelectContent(null);
            onSelectWpCollection?.(null);
          }}
        >
          <ChevronLeftIcon size={14} />
        </button>
      )}
      <h2 title={open ? open.path : undefined}>
        {openKey === CONTENT_KEY
          ? "Content collections"
          : openKey === WP_KEY
            ? "WordPress"
            : open
              ? open.label
              : "CMS Collections"}
      </h2>
    </div>,
    <button
      className="ghost"
      title="New collection"
      onClick={() => setCreating(true)}
    >
      <PlusIcon size={14} />
    </button>,
  );

  return (
    <div className="panel__body__view">
      {creating && (
        <div className="cms-collection">
          <div className="cms-collection__head">
            <CmsIcon size={14} />
            <input
              autoFocus
              placeholder="Collection name"
              aria-label="New collection name"
              onBlur={(e) => create(e.target.value)}
              onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  e.currentTarget.value = "";
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
        </div>
      )}

      {!open &&
        openKey !== CONTENT_KEY &&
        openKey !== WP_KEY &&
        contentCollections.length > 0 && (
          <div
            className="cms-collection"
            role="button"
            tabIndex={0}
            onClick={() => setOpenKey(CONTENT_KEY)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setOpenKey(CONTENT_KEY);
              }
            }}
            title={
              content.configPath
                ? `Declared in ${content.configPath}`
                : undefined
            }
          >
            <CollectionIcon size={14} />
            <span className="cms-collection-name">Content collections</span>
            <span className="cms-collection-count">
              {contentCollections.length === 1
                ? "1 collection"
                : `${contentCollections.length} collections`}
            </span>
            <span className="cms-collection-chevron" aria-hidden="true">
              <ChevronRightIcon size={10} />
            </span>
          </div>
        )}

      {openKey === CONTENT_KEY &&
        contentCollections.map((c) => {
          const loader = contentLoader(c.loader);
          return (
            <div
              key={c.name}
              className={`cms-collection ${selectedContent === c.name ? "on" : ""} ${c.error ? "broken" : ""}`}
              onClick={() => onSelectContent(c.name)}
              title={
                c.editable
                  ? `${loader?.kind === "file" ? loader.file : loader?.base} — ${loader?.kind} loader`
                  : "Built by a loader in this project: read-only"
              }
            >
              {c.editable ? <CmsIcon size={14} /> : <HideIcon size={14} />}
              <span className="cms-collection-name">{labelize(c.name)}</span>
              <span className="cms-collection-count">
                {c.error
                  ? "unreadable"
                  : c.count === 1
                    ? "1 entry"
                    : `${c.count} entries`}
              </span>
              <span className="cms-collection-chevron">
                <ChevronRightIcon size={10} />
              </span>
            </div>
          );
        })}

      {!open &&
        openKey !== CONTENT_KEY &&
        openKey !== WP_KEY &&
        showWpGroup && (
          <div
            className="cms-collection cms-collection--wp-group"
            role="button"
            tabIndex={0}
            onClick={() => setOpenKey(WP_KEY)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setOpenKey(WP_KEY);
              }
            }}
            title="WordPress — read-only collections"
          >
            <div className="cms-collection__head">
              <div className="cms-collection__head__title">
                <CollectionIcon size={14} />
                <span className="cms-collection-name">WordPress</span>
              </div>
              {onOpenDataSources && (
                <button
                  className="ghost row-action"
                  title="Manage in Data Sources"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDataSources();
                  }}
                >
                  <GearIcon size={13} />
                </button>
              )}
            </div>

            <div className="cms-collection__body">
              <span className="cms-collection-count">
                {wpRows.length === 1
                  ? "1 collection"
                  : `${wpRows.length} collections`}
              </span>
              {/* <span className="cms-collection-chevron" aria-hidden="true">
                <ChevronRightIcon size={10} />
              </span> */}
            </div>
          </div>
        )}

      {openKey === WP_KEY && wpRows.length === 0 && (
        <div className="props-empty">
          WordPress site unreachable.
          <div style={{ marginTop: 8 }}>
            <button
              className="primary"
              style={{ marginRight: 8 }}
              onClick={refresh}
            >
              Retry
            </button>
            {onOpenDataSources && (
              <button className="ghost" onClick={onOpenDataSources}>
                Check connection in Data Sources
              </button>
            )}
          </div>
        </div>
      )}

      {openKey === WP_KEY &&
        wpRows.map((row) => (
          <div
            key={row.key}
            className={`cms-collection ${selectedContent === row.collectionName ? "on" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => {
              if (row.sourceId && row.restBase && onSelectWpCollection) {
                onSelectWpCollection({
                  name: row.collectionName,
                  label: row.label,
                  sourceId: row.sourceId,
                  restBase: row.restBase,
                });
              } else {
                onSelectContent(row.collectionName);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (row.sourceId && row.restBase && onSelectWpCollection) {
                  onSelectWpCollection({
                    name: row.collectionName,
                    label: row.label,
                    sourceId: row.sourceId,
                    restBase: row.restBase,
                  });
                } else {
                  onSelectContent(row.collectionName);
                }
              }
            }}
            title="WordPress — read-only"
          >
            <div className="cms-collection__head">
              <div className="cms-collection__head__title">
                <HideIcon size={14} />
                <span className="cms-collection-name">{row.label}</span>
              </div>
              <span className="cms-collection-chevron">
                <ChevronRightIcon size={10} />
              </span>
            </div>
            {/* <span className="badge">WP</span> */}
          </div>
        ))}

      {!open &&
        openKey !== CONTENT_KEY &&
        openKey !== WP_KEY &&
        groups.map((group) => (
          <div
            key={group.key}
            className="cms-collection"
            onClick={() => setOpenKey(group.key)}
            title={group.path}
          >
            {/* Every group is a container you open, whether it's a folder of JSON
                collections or a source file holding several — one glyph for both. */}
            <FolderDefaultIcon size={14} />
            <span className="cms-collection-name">{group.label}</span>
            {group.badge && <span className="badge">{group.badge}</span>}
            <span className="cms-collection-count">
              {group.items.length === 1
                ? "1 collection"
                : `${group.items.length} collections`}
            </span>
            <span className="cms-collection-chevron">
              <ChevronRightIcon size={10} />
            </span>
          </div>
        ))}

      {open &&
        open.items.map((c) => (
          <div
            key={c.rel}
            className={`cms-collection ${selectedRel === c.rel ? "on" : ""} ${c.error ? "broken" : ""}`}
            onClick={() => onSelect(c.rel)}
            title={c.error ? `src/${c.rel} — ${c.error}` : `src/${c.rel}`}
          >
            <CmsIcon size={14} />
            <span className="cms-collection-name">{c.label}</span>
            <span className="cms-collection-count">
              {c.error
                ? "unreadable"
                : c.single || c.items.length === 1
                  ? "1 item"
                  : `${c.items.length} items`}
            </span>
            <button
              className="ghost row-action"
              title="Collection settings"
              onClick={(e) => {
                e.stopPropagation();
                if (!c.error) onOpenSettings(c.rel);
              }}
              disabled={!!c.error}
            >
              <GearIcon size={13} />
            </button>
            <span className="cms-collection-chevron">
              <ChevronRightIcon size={10} />
            </span>
          </div>
        ))}

      {collections.length === 0 &&
        contentCollections.length === 0 &&
        !showWpGroup &&
        !creating && (
          <div className="props-empty">
            No content found in <code>src/</code>.
            <div style={{ marginTop: 10 }}>
              <button className="primary" onClick={() => setCreating(true)}>
                New collection
              </button>
            </div>
          </div>
        )}
    </div>
  );
}
