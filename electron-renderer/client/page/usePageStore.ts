// consumer: page-model Zustand store — project lifecycle state extracted from App.tsx.
// This store must not import any other store (panels, etc.).

import { create } from 'zustand';
import { useEffect } from 'react';
import { ipc } from '../../platform/ipc';
import { pageRepo } from '../../platform/pageRepo';
import { persistPage as persistPageFile, persistSource as persistSourceFile } from '../../features/pages/pageSave.ts';
import { nextSelectedIdAfterReload } from '../../../engine/page/pageModelQueries';
import type { CollectionInfo } from '../../../engine/page/dataSuggest.js';
import type { EditorPageState } from '../../features/pages/usePageModel';
import type { ScanPage, InjectedRoute } from '../../features/pages/PagesPanel.tsx';
import type { PageModel, Node, Insertable } from '../../../engine/page/pageModel';
import { isParent } from '../../../engine/page/node';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProjectRef = { path: string; name: string };

/** A page file opened from the pages list — always the root of the edit stack. */
export type PageEntry = {
  kind: 'page';
  name: string;
  path: string;
  route: string;
};

/**
 * A component (or layout — layouts drill in as components) opened from an
 * instance on the canvas. The focus fields say which instance in the host file
 * the drill-in came from, so the canvas can keep it framed.
 */
export type ComponentEntry = {
  kind: 'component';
  name: string;
  path: string;
  focusPath?: string | null;
  focusOcc?: number;
  focusWhole?: boolean;
  hostKey?: string | null;
};

/** A dev-server route that is not a file in this project. Never on the stack. */
export type RouteEntry = {
  kind: 'route';
  name: string;
  route: string;
  from?: string;
};

/** What the drill-in stack actually pushes: a page root, then components. */
export type EditStackEntry = PageEntry | ComponentEntry;

/** What the editor has open: a stack entry, or a file-less injected route. */
export type CurrentPage = EditStackEntry | RouteEntry;

/** The file the open entry edits, or null for a route (it has none). */
export function filePathOf(page: CurrentPage | null | undefined): string | null {
  if (!page) return null;
  switch (page.kind) {
    case 'page':
    case 'component':
      return page.path;
    case 'route':
      return null;
  }
}

/**
 * The entry pushed when drilling into `target` from an instance at `hostPath`.
 * Drilling from inside a component keeps the outermost instance framed: the
 * focus fields carry over from the component on top of the stack.
 */
export function drillInEntry(
  stack: readonly EditStackEntry[],
  target: { name: string; path: string },
  host: { hostPath: string | null | undefined; hostOcc: number; hostIsLayout: boolean },
): ComponentEntry {
  const top = stack[stack.length - 1];
  const parent = top?.kind === 'component' && top.focusPath != null ? top : null;
  return {
    kind: 'component',
    name: target.name,
    path: target.path,
    focusPath: parent ? parent.focusPath : (host.hostPath ?? null),
    focusOcc: parent ? (parent.focusOcc ?? 0) : host.hostOcc,
    focusWhole: parent ? !!parent.focusWhole : host.hostIsLayout,
    hostKey: host.hostPath ?? null,
  };
}

/** The URL route the open entry serves, or null for a component (it has none). */
export function routeOf(page: CurrentPage | null | undefined): string | null {
  if (!page) return null;
  switch (page.kind) {
    case 'page':
    case 'route':
      return page.route;
    case 'component':
      return null;
  }
}

/** Component (or layout-as-insertable) from `project:scan`. */
// A type alias, not an interface: aliases are assignable to RankableItem's
// index signature without carrying one themselves.
export type PaletteComponent = {
  path: string;
  name: string;
  folder?: string;
  instances?: number;
};

/** A component or layout off `project:scan` (see electron/project/project.ts ScannedComponent). */
export type ScanComponent = PaletteComponent & {
  slots?: string[];
  slotText?: boolean;
  hasRest?: boolean;
  extendsTag?: string | null;
  renderTag?: { tag?: string; prop?: string; options?: string[] } | null;
  schema?: unknown[];
  isLayout?: boolean;
};

/**
 * A layout off `project:scan` — the same record as a component, flagged
 * `isLayout`. A type alias over ScanComponent (not `& ScanLayout`, an
 * interface) so it still fits consumers that take an open record.
 */
export type ScanLayoutEntry = ScanComponent;

export type ProjectScan = {
  pages: ScanPage[];
  layouts: ScanLayoutEntry[];
  components: ScanComponent[];
  pageFolders?: string[];
  componentFolders?: string[];
  trailingSlash?: string;
};

export type DynamicEntry = {
  route?: string;
  label?: string;
  props?: unknown;
  [key: string]: unknown;
};

// ---------------------------------------------------------------------------
// Open-file deps (call-time injection — replaces wire())
// ---------------------------------------------------------------------------

/** Deps passed explicitly by the compositor when opening a page or component. */
export type OpenFileDeps = {
  flushSave: () => Promise<void>;
  setPageState: (s: EditorPageState | null) => void;
  setSelectedId: (id: string | null) => void;
  dropPageHistory: () => void;
  releaseDockDraft: (reason: 'page' | 'ide', nextDocKey: string | null) => Promise<boolean>;
  /** Only needed by reloadFromDisk. */
  setRefreshKey?: (fn: (k: number) => number) => void;
};

// ---------------------------------------------------------------------------
// Internal helpers (re-defined here to avoid cross-file dependency)
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

function isProjectScan(value: unknown): value is ProjectScan {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value['pages']) &&
    Array.isArray(value['layouts']) &&
    Array.isArray(value['components'])
  );
}

type TypedPageReadResult = { editable: boolean; model?: PageModel; source?: string; reason?: string; dirty?: boolean; path?: string; digest?: string };

function isPageReadResult(value: unknown): value is TypedPageReadResult {
  if (!value || typeof value !== 'object') return false;
  return typeof Reflect.get(value, 'editable') === 'boolean';
}

function openingSelection(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return findElementByTag(list, 'body') || outermostNode(list);
}

function outermostNode(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return (
    list.find((n: Node) => n.kind === 'element' || n.kind === 'component') ||
    list[0] ||
    null
  );
}

function findElementByTag(nodes: Node[], tag: string): Node | null {
  for (const n of nodes || []) {
    if (n.kind === 'element' && String(n.name).toLowerCase() === tag) return n;
    if (isParent(n) && Array.isArray(n.children)) {
      const found: Node | null = findElementByTag(n.children, tag);
      if (found) return found;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export interface PageStore {
  // State
  project: ProjectRef | null;
  scan: ProjectScan;
  projectClasses: string[];
  markupClasses: string[];
  currentPage: CurrentPage | null;
  editStack: EditStackEntry[];
  dynamicPaths: DynamicEntry[];
  injectedRoutes: InjectedRoute[];
  collectionSamples: Record<string, unknown>;
  collections: CollectionInfo[];
  dynamicIndex: number;
  dynamicError: string | null;
  // Next selected id after a clean disk reload. Compositor writes it into
  // the selection store (ADR-0009). Seq bumps so the same id still notifies.
  reloadSelectedId: string | null;
  reloadSelectedSeq: number;

  // Actions
  setProject: (project: ProjectRef | null) => void;
  setScan: (scan: ProjectScan) => void;
  setProjectClasses: (classes: string[]) => void;
  setCurrentPage: (page: CurrentPage | null) => void;
  setDynamicPaths: (paths: DynamicEntry[]) => void;
  setInjectedRoutes: (routes: InjectedRoute[]) => void;
  setCollectionSamples: (samples: Record<string, unknown>) => void;
  setCollections: (cols: CollectionInfo[]) => void;
  setDynamicIndex: (fn: number | ((i: number) => number)) => void;
  setDynamicError: (err: string | null) => void;
  publishReloadSelection: (
    previous: Node[],
    next: Node[],
    previousSelectedId: string | null,
  ) => void;

  // Project lifecycle actions
  rescan: (projectPath: string, onTrailingSlash?: (s: string) => void) => Promise<ProjectScan | null>;
  openFile: (entry: CurrentPage, deps: OpenFileDeps) => Promise<boolean>;
  selectPage: (page: ScanPage, deps: OpenFileDeps) => Promise<void>;
  selectRoute: (entry: InjectedRoute, deps: OpenFileDeps) => Promise<void>;
  reloadFromDisk: (deps: OpenFileDeps) => Promise<void>;
  closeComponent: (deps: OpenFileDeps) => Promise<void>;

  persistPage: typeof persistPageFile;
  persistSource: typeof persistSourceFile;

  // Derived (kept as a getter / action for memoised consumers)
  getInsertables: () => ScanComponent[];
}

const EMPTY_SCAN: ProjectScan = { pages: [], layouts: [], components: [] };

export const usePageStore = create<PageStore>()((set, get) => ({
  // ---- state ----
  project: null,
  scan: EMPTY_SCAN,
  projectClasses: [],
  markupClasses: [],
  currentPage: null,
  editStack: [],
  dynamicPaths: [],
  injectedRoutes: [],
  collectionSamples: {},
  collections: [],
  dynamicIndex: 0,
  dynamicError: null,
  reloadSelectedId: null,
  reloadSelectedSeq: 0,

  // ---- plain setters ----
  setProject(project) { set({ project }); },
  setScan(scan) { set({ scan }); },
  setProjectClasses(projectClasses) { set({ projectClasses }); },
  setCurrentPage(currentPage) { set({ currentPage }); },
  setDynamicPaths(dynamicPaths) { set({ dynamicPaths }); },
  setInjectedRoutes(injectedRoutes) { set({ injectedRoutes }); },
  setCollectionSamples(collectionSamples) { set({ collectionSamples }); },
  setCollections(collections) { set({ collections }); },
  setDynamicIndex(fn) {
    if (typeof fn === 'function') {
      set((s) => ({ dynamicIndex: fn(s.dynamicIndex) }));
    } else {
      set({ dynamicIndex: fn });
    }
  },
  setDynamicError(dynamicError) { set({ dynamicError }); },
  publishReloadSelection(previous, next, previousSelectedId) {
    const id = nextSelectedIdAfterReload(previous, next, previousSelectedId);
    set((s) => ({
      reloadSelectedId: id,
      reloadSelectedSeq: s.reloadSelectedSeq + 1,
    }));
  },

  // ---- persist helpers ----
  persistPage: persistPageFile,
  persistSource: persistSourceFile,

  // ---- derived ----
  getInsertables() {
    const { scan } = get();
    return [...scan.components, ...scan.layouts];
  },

  // ---- project lifecycle ----

  async rescan(projectPath, onTrailingSlash?) {
    const r = await ipc.project.scan(projectPath);
    const result = r.ok && isProjectScan(r.value) ? r.value : null;
    if (result) set({ scan: result });
    if (result?.trailingSlash && onTrailingSlash) {
      onTrailingSlash(String(result.trailingSlash));
    }
    ipc.project
      .listClasses(projectPath)
      .then((rc) => {
        const classes =
          rc.ok && Array.isArray(rc.value)
            ? rc.value.filter((c): c is string => typeof c === 'string')
            : [];
        set({ projectClasses: classes });
      })
      .catch(() => {});
    ipc.project
      .listMarkupClasses(projectPath)
      .then((rc) => {
        const classes =
          rc.ok && Array.isArray(rc.value)
            ? rc.value.filter((c): c is string => typeof c === 'string')
            : [];
        set({ markupClasses: classes });
      })
      .catch(() => {});
    return result;
  },

  async openFile(entry, deps) {
    const nextKey = entry.kind === 'route' ? null : entry.path;
    const currentKey = filePathOf(get().currentPage);
    if (currentKey && currentKey !== nextKey) {
      const ok = await deps.releaseDockDraft('page', nextKey);
      if (!ok) return false;
    }
    await deps.flushSave();
    set({ currentPage: entry });
    deps.setSelectedId(null);
    // A route is served by the dev server, not a file — nothing to read.
    if (entry.kind === 'route') return true;
    const rp = await pageRepo.read(entry.path);
    const result = rp.ok && isPageReadResult(rp.value) ? rp.value : null;
    if (!result) {
      deps.setPageState(null);
      return true;
    }
    deps.setPageState({ ...result, dirty: false, path: entry.path });
    if (result?.model?.nodes) {
      const start =
        entry.kind === 'component'
          ? openingSelection(result.model.nodes)
          : outermostNode(result.model.nodes);
      if (start) deps.setSelectedId(start.id);
    }
    deps.dropPageHistory();
    return true;
  },

  async selectPage(page, deps) {
    const opened = await get().openFile({ ...page, kind: 'page' }, deps);
    if (!opened) return;
    set({ editStack: [{ ...page, kind: 'page' }] });
  },

  async selectRoute(entry, deps) {
    const currentKey = filePathOf(get().currentPage);
    if (currentKey) {
      const ok = await deps.releaseDockDraft('page', null);
      if (!ok) return;
    }
    await deps.flushSave();
    set({ editStack: [] });
    const routeEntry: CurrentPage = {
      kind: 'route',
      name: entry.route,
      route: entry.route,
    };
    if (entry.from != null) routeEntry.from = entry.from;
    set({ currentPage: routeEntry });
    deps.setPageState(null);
    deps.setSelectedId(null);
  },

  async reloadFromDisk(deps) {
    const proj = get().project;
    const openPath = filePathOf(get().currentPage);
    if (!proj) return;
    const result = await get().rescan(proj.path);
    if (!openPath || !result) return;
    const stillThere =
      result.pages.some((p) => p.path === openPath) ||
      result.components.some((c) => c.path === openPath) ||
      result.layouts.some((l) => l.path === openPath);
    if (stillThere) {
      const rf = await pageRepo.read(openPath);
      const fresh = rf.ok && isPageReadResult(rf.value) ? rf.value : null;
      if (!fresh) return;
      deps.setPageState({ ...fresh, dirty: false, path: openPath });
      deps.setSelectedId(null);
      deps.dropPageHistory();
    } else {
      const next = result.pages[0] || null;
      if (next) {
        const opened = await get().openFile({ ...next, kind: 'page' }, deps);
        if (!opened) return;
      } else {
        set({ currentPage: null });
        deps.setPageState(null);
        deps.setSelectedId(null);
      }
      set({ editStack: next ? [{ ...next, kind: 'page' }] : [] });
    }
    deps.setRefreshKey?.((k) => k + 1);
  },

  async closeComponent(deps) {
    const { editStack } = get();
    if (editStack.length < 2) return;
    const next = editStack.slice(0, -1);
    const top = next[next.length - 1];
    if (top) {
      const opened = await get().openFile(top, deps);
      if (!opened) return;
    }
    set({ editStack: next });
  },
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectProject = (s: PageStore) => s.project;
export const selectScan = (s: PageStore) => s.scan;
export const selectProjectClasses = (s: PageStore) => s.projectClasses;
export const selectMarkupClasses = (s: PageStore) => s.markupClasses;
export const selectCurrentPage = (s: PageStore) => s.currentPage;
export const selectEditStack = (s: PageStore) => s.editStack;
export const selectDynamicPaths = (s: PageStore) => s.dynamicPaths;
export const selectInjectedRoutes = (s: PageStore) => s.injectedRoutes;
export const selectCollectionSamples = (s: PageStore) => s.collectionSamples;
export const selectCollections = (s: PageStore) => s.collections;
export const selectDynamicIndex = (s: PageStore) => s.dynamicIndex;
export const selectDynamicError = (s: PageStore) => s.dynamicError;
export const selectReloadSelectedId = (s: PageStore) => s.reloadSelectedId;
export const selectReloadSelectedSeq = (s: PageStore) => s.reloadSelectedSeq;

// ---------------------------------------------------------------------------
// Companion effects hook (file-watcher + collections)
// ---------------------------------------------------------------------------

export type PageStoreEffectsDeps = {
  setPageState: (s: EditorPageState | null) => void;
  setSelectedId: (id: string | null) => void;
  pageStateRef: React.MutableRefObject<{ pageState: EditorPageState | null; currentPage: CurrentPage | null }>;
  getSelectedId: () => string | null;
};

export function usePageStoreEffects(deps: PageStoreEffectsDeps) {
  const { setPageState, setSelectedId, pageStateRef, getSelectedId } = deps;

  // File-watcher effect: external changes → rescan + hot-reload
  useEffect(() => {
    const off = ipc.fs.onChanged(async (data: unknown) => {
      const filesUnknown = isRecord(data) ? data['files'] : undefined;
      const files = Array.isArray(filesUnknown)
        ? filesUnknown.filter((f): f is string => typeof f === 'string')
        : [];
      const proj = usePageStore.getState().project;
      if (!proj) return;

      const scanResult = await usePageStore.getState().rescan(proj.path);
      if (!scanResult) return;

      const { currentPage: page, pageState: state } = pageStateRef.current;
      if (!page) return;
      const pagePath = filePathOf(page);
      const affectsPage =
        files.includes(pagePath || '') ||
        files.some((f: string) => f.toLowerCase().endsWith('.html'));
      if (!affectsPage) return;

      // Current page deleted externally.
      if (!scanResult.pages.some((p) => p.path === pagePath)) {
        usePageStore.setState({ currentPage: null });
        setPageState(null);
        setSelectedId(null);
        return;
      }

      // Hot-reload the current page's model unless the user has unsaved edits.
      if (state?.dirty) return;
      if (!pagePath) return;

      const rr = await pageRepo.read(pagePath);
      if (!rr.ok || !isPageReadResult(rr.value)) return;
      const result = rr.value;
      if (!result.editable || !result.model || !state?.model) {
        setPageState({ ...result, dirty: false, path: pagePath });
        setSelectedId(null);
        return;
      }

      // Re-select the node at the same tree position (ids regenerate).
      // Compositor writes reloadSelectedId into the selection store (ADR-0009).
      setPageState({ ...result, dirty: false, path: pagePath });
      usePageStore.getState().publishReloadSelection(
        state.model.nodes,
        result.model.nodes,
        getSelectedId(),
      );
    });
    return off;
  }, []); // mount-only: reads live state via getState()

  // CollectionSamples reset effect: clear on project path change
  useEffect(() => {
    const project = usePageStore.getState().project;
    void project; // force subscription through the hook
    usePageStore.setState({ collectionSamples: {} });
    // We use the project path as the dep by subscribing via the store selector
    // in the outer effect; here we just need a stable function reference.
  }, []);

  // Collections effect: load collections list + subscribe to CMS changes
  const projectPath = usePageStore((s) => s.project?.path);
  useEffect(() => {
    if (!projectPath) return undefined;
    let live = true;
    ipc.content.collections(projectPath).then((r) => {
      if (!live) return;
      const cols = parseCollections(r);
      usePageStore.setState({ collections: cols });
    });
    const off = ipc.cms.onChanged(() => {
      ipc.content.collections(projectPath).then((r) => {
        if (!live) return;
        const cols = parseCollections(r);
        usePageStore.setState({ collections: cols });
      });
    });
    return () => {
      live = false;
      off?.();
    };
  }, [projectPath]);
}

// Standalone reset effect for collectionSamples on project change —
// exported so App.tsx can call it inside a useEffect([project?.path]) if needed.
export function useCollectionSamplesReset() {
  const projectPath = usePageStore((s) => s.project?.path);
  useEffect(() => {
    usePageStore.setState({ collectionSamples: {} });
  }, [projectPath]);
}

function parseCollections(r: unknown): CollectionInfo[] {
  if (!isRecord(r)) return [];
  const ok = r['ok'];
  const value = r['value'];
  if (!(ok && isRecord(value) && Array.isArray(value['collections'])))
    return [];
  const cols: CollectionInfo[] = [];
  for (const c of value['collections'] as unknown[]) {
    if (!isRecord(c)) continue;
    const { name, count } = c;
    if (typeof name !== 'string') continue;
    const entry: CollectionInfo = { name };
    if (typeof count === 'number') entry.count = count;
    cols.push(entry);
  }
  return cols;
}
