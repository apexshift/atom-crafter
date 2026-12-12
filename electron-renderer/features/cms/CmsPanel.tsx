import React, {
  useCallback,
  useState,
  type KeyboardEvent,
} from "react";
import { useSubscription } from "../../framework";
import { usePanelViewHead } from "../../primitives/ui/Panel.tsx";
import {
  ipc,
  type CmsFile,
  type ContentCollectionSummary,
  type ContentCollectionsResult,
  type WpSourceEntry,
} from "../../platform/ipc";
import {
  CmsIcon,
  PlusIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  GearIcon,
  FolderDefaultIcon,
  CollectionIcon,
  HideIcon,
} from "../../primitives/icons/index.ts";
import {
  collectionOf,
  labelize,
  type CmsCollection,
  type CmsFileInput,
} from "./cmsSchema.js";
import type { ShowToast } from "../../../engine/page/pageModel.ts";

import {
  CONTENT_KEY,
  WP_KEY,
  asCmsFileInput,
  asCoveredPaths,
  buildGroups,
  buildWpRows,
  groupOf,
  type WpCollectionMeta,
} from "./cmsPanelModel.ts";
import { ContentCollectionList, ContentGroupEntry } from "./CmsContentSection.tsx";
import { WpCollectionList, WpGroupEntry } from "./CmsWordPressSection.tsx";
import { rowButton } from "./rowButton.ts";

export type { WpCollectionMeta };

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
    // Typed by the bridge contract; main decodes sources.json before sending it.
    if (wpResult.ok) setWpSources(wpResult.value.sources);
  }, [project.path]);

  // refreshKey bumps when the editor saves — our own writes don't come back
  // through the watcher, so the item counts would otherwise go stale.
  useSubscription(() => {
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
  const wpRows = buildWpRows(wpCollections, wpSources);
  const groups = buildGroups(collections, currentFile);


  // Reopening the panel with a collection already open lands inside its
  // group rather than back at the top.
  const [landedFor, setLandedFor] = useState<{ selectedRel: typeof selectedRel; files: typeof files } | null>(null);
  if (landedFor === null || landedFor.selectedRel !== selectedRel || landedFor.files !== files) {
    setLandedFor({ selectedRel, files });
    const c = selectedRel && openKey === null ? collections.find((x) => x.rel === selectedRel) : undefined;
    if (c) setOpenKey(groupOf(c).key);
  }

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
          <ContentGroupEntry
            count={contentCollections.length}
            configPath={content.configPath}
            onOpen={() => setOpenKey(CONTENT_KEY)}
          />
        )}

      {openKey === CONTENT_KEY && (
        <ContentCollectionList
          collections={contentCollections}
          selectedContent={selectedContent}
          onSelectContent={onSelectContent}
        />
      )}

      {!open &&
        openKey !== CONTENT_KEY &&
        openKey !== WP_KEY &&
        showWpGroup && (
          <WpGroupEntry
            count={wpRows.length}
            onOpen={() => setOpenKey(WP_KEY)}
            onOpenDataSources={onOpenDataSources}
          />
        )}

      {openKey === WP_KEY && (
        <WpCollectionList
          rows={wpRows}
          selectedContent={selectedContent}
          onRetry={refresh}
          onOpenDataSources={onOpenDataSources}
          onSelectContent={onSelectContent}
          onSelectWpCollection={onSelectWpCollection}
        />
      )}


      {!open &&
        openKey !== CONTENT_KEY &&
        openKey !== WP_KEY &&
        groups.map((group) => (
          <div
            key={group.key}
            className="cms-collection"
            {...rowButton(() => setOpenKey(group.key))}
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
        open.items.map((c) => {
          const count = c.error
            ? "unreadable"
            : c.single || c.items.length === 1
              ? "1 item"
              : `${c.items.length} items`;
          return (
            <div
              key={c.rel}
              className={`cms-collection ${selectedRel === c.rel ? "on" : ""} ${c.error ? "broken" : ""}`}
              {...rowButton(() => onSelect(c.rel))}
              aria-label={`${c.label} ${count}`}
              aria-current={selectedRel === c.rel || undefined}
              title={c.error ? `src/${c.rel} — ${c.error}` : `src/${c.rel}`}
            >
              <CmsIcon size={14} />
              <span className="cms-collection-name">{c.label}</span>
              <span className="cms-collection-count">{count}</span>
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
          );
        })}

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
