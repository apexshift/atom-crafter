// consumer: page-model Zustand store — project lifecycle state extracted from App.tsx.
// This store must not import any other store (panels, etc.).

import { create } from 'zustand';
import { useEffect } from 'react';
import { ipc } from '../ipc/ipc';
import { pageRepo } from '../repos/pageRepo';
import { useSelectionStore } from '../selection/useSelectionStore';
import type { CollectionInfo } from './dataSuggest.js';
import type { EditorPageState } from './usePageModel';
import type { ScanPage, InjectedRoute } from '../panels/PagesPanel.tsx';
import type { PageModel, Node, Insertable } from './pageModel';
import type { PaletteComponent } from '../panels/PalettePanel.tsx';
import type { ScanLayout } from '../panels/PagesPanel.tsx';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProjectRef = { path: string; name: string };

export type EditStackEntry = {
  kind: string;
  name: string;
  path?: string;
  route?: string;
  from?: string;
  focusPath?: string | null;
  focusOcc?: number;
  focusWhole?: boolean;
  hostKey?: string | null;
  [key: string]: unknown;
};

export type CurrentPage = EditStackEntry;

type ScanComponent = PaletteComponent &
  Insertable & {
    props?: unknown;
    rest?: boolean;
    htmlBase?: string;
    [key: string]: unknown;
  };

type ScanLayoutEntry = ScanLayout &
  Insertable & {
    slots?: string[];
    slotText?: boolean;
    hasRest?: boolean;
    props?: unknown;
    htmlBase?: string;
    rest?: boolean;
    [key: string]: unknown;
  };

export type ProjectScan = {
  pages: ScanPage[];
  layouts: ScanLayoutEntry[];
  components: ScanComponent[];
  pageFolders?: string[];
  trailingSlash?: string;
  [key: string]: unknown;
};

export type DynamicEntry = {
  route?: string;
  label?: string;
  props?: unknown;
  [key: string]: unknown;
};

// ---------------------------------------------------------------------------
// Dependency injection
// ---------------------------------------------------------------------------

export type PageStoreDeps = {
  // From usePageModel
  flushSave: () => Promise<void>;
  setPageState: (s: EditorPageState | null) => void;
  setSelectedId: (id: string | null) => void;
  dropPageHistory: () => void;
  // Cross-store reactions — wired by the Compositor, will become explicit
  // useEffect reactions when the Compositor rescue (Candidate 2) lands.
  setDevice: (d: string) => void;
  setBusy: (msg: string | null) => void;
  setManagerView: (panel: string, view: string) => void;
  setRefreshKey: (fn: (k: number) => number) => void;
  onTrailingSlash?: (s: string) => void;
  // From App.tsx
  startPreview: (path: string) => Promise<void>;
  showToast: (msg: string, kind?: string) => void;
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

type TypedPageReadResult = { editable: boolean; model?: PageModel; source?: string; reason?: string; dirty?: boolean; path?: string };

function isPageReadResult(value: unknown): value is TypedPageReadResult {
  if (!value || typeof value !== 'object') return false;
  return typeof Reflect.get(value, 'editable') === 'boolean';
}

// Position (index trail) of a node in the tree, for re-selecting the
// equivalent node after an external reload regenerates ids.
function pathOfNode(
  nodes: Node[],
  id: string,
  trail: number[] = [],
): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i] as Node | undefined;
    if (!n) continue;
    if (n.id === id) return [...trail, i];
    if (Array.isArray(n.children)) {
      const p: number[] | null = pathOfNode(n.children, id, [...trail, i]);
      if (p) return p;
    }
  }
  return null;
}

function nodeAtPath(
  nodes: Node[] | null | undefined,
  trail: number[],
): Node | null {
  let list: Node[] | null | undefined = nodes;
  let node: Node | null = null;
  for (const i of trail) {
    node = list?.[i] ?? null;
    if (!node) return null;
    list = Array.isArray(node.children) ? node.children : [];
  }
  return node;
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
    if (Array.isArray(n.children)) {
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
  currentPage: CurrentPage | null;
  editStack: EditStackEntry[];
  dynamicPaths: DynamicEntry[];
  injectedRoutes: InjectedRoute[];
  collectionSamples: Record<string, unknown>;
  collections: CollectionInfo[];
  dynamicIndex: number;
  dynamicError: string | null;

  // Internal: injected deps (not exposed as a selector)
  _deps: PageStoreDeps | null;

  // Actions
  wire: (deps: PageStoreDeps) => void;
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

  // Project lifecycle actions
  rescan: (projectPath: string) => Promise<ProjectScan | null>;
  loadProject: (projectPath: string) => Promise<void>;
  leaveProject: (next?: string | null) => Promise<void>;
  openFile: (entry: CurrentPage) => Promise<void>;
  selectPage: (page: ScanPage) => Promise<void>;
  selectRoute: (entry: InjectedRoute) => Promise<void>;
  reloadFromDisk: () => Promise<void>;
  closeComponent: () => Promise<void>;

  // Persist helpers (used by usePageModel via injection)
  persistPage: (pagePath: string, model: PageModel) => Promise<void>;
  persistSource: (pagePath: string, source: string) => Promise<void>;

  // Derived (kept as a getter / action for memoised consumers)
  getInsertables: () => Insertable[];
}

const EMPTY_SCAN: ProjectScan = { pages: [], layouts: [], components: [] };

export const usePageStore = create<PageStore>()((set, get) => ({
  // ---- state ----
  project: null,
  scan: EMPTY_SCAN,
  projectClasses: [],
  currentPage: null,
  editStack: [],
  dynamicPaths: [],
  injectedRoutes: [],
  collectionSamples: {},
  collections: [],
  dynamicIndex: 0,
  dynamicError: null,
  _deps: null,

  // ---- plain setters (kept for effects that stay in App.tsx) ----
  wire(deps) { set({ _deps: deps }); },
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

  // ---- persist helpers ----
  async persistPage(pagePath, model) {
    const r = await pageRepo.write({ pagePath, model });
    if (!r.ok) throw new Error(r.error.message);
  },
  async persistSource(pagePath, source) {
    const r = await pageRepo.writeRaw({ pagePath, source });
    if (!r.ok) throw new Error(r.error.message);
  },

  // ---- derived ----
  getInsertables() {
    const { scan } = get();
    return [...scan.components, ...scan.layouts];
  },

  // ---- project lifecycle ----

  async rescan(projectPath) {
    const r = await ipc.project.scan(projectPath);
    const result = r.ok && isProjectScan(r.value) ? r.value : null;
    if (result) set({ scan: result });
    if (result?.trailingSlash) {
      get()._deps?.onTrailingSlash?.(String(result.trailingSlash));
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
    return result;
  },

  async loadProject(projectPath) {
    const deps = get()._deps;
    if (!deps) return;
    const name = projectPath.split(/[\\/]/).filter(Boolean).pop() || projectPath;
    set({ project: { path: projectPath, name } });
    deps.setManagerView('manager', 'navigator');
    deps.setDevice('desktop');
    ipc.recents.add(projectPath);
    const result = await get().rescan(projectPath);
    if (!result) {
      deps.setBusy(null);
      deps.showToast("Couldn't scan that project.", 'error');
      return;
    }

    const hasDepsResult = await ipc.project.hasNodeModules(projectPath);
    const hasDeps = hasDepsResult.ok ? hasDepsResult.value : false;
    if (!hasDeps) {
      const installResult = await ipc.project.installDeps(projectPath);
      if (!installResult.ok) {
        deps.showToast(installResult.error.message, 'error');
      }
      deps.setBusy(null);
    }
    deps.startPreview(projectPath);
    ipc.project.watch(projectPath);

    const first =
      result.pages.find((p) => p.name === 'index.astro') ||
      result.pages[0] ||
      null;
    if (first) await get().selectPage(first);
  },

  async leaveProject(next = null) {
    const deps = get()._deps;
    if (deps) await deps.flushSave();
    await ipc.project.close(next);
  },

  async openFile(entry) {
    const deps = get()._deps;
    if (!deps) return;
    await deps.flushSave();
    set({ currentPage: entry });
    deps.setSelectedId(null);
    if (!entry.path) return;
    const rp = await pageRepo.read(entry.path);
    const result = rp.ok && isPageReadResult(rp.value) ? rp.value : null;
    if (!result) {
      deps.setPageState(null);
      return;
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
  },

  async selectPage(page) {
    set({ editStack: [{ ...page, kind: 'page' }] });
    await get().openFile({ ...page, kind: 'page' });
  },

  async selectRoute(entry) {
    const deps = get()._deps;
    if (!deps) return;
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

  async reloadFromDisk() {
    const deps = get()._deps;
    if (!deps) return;
    const proj = get().project;
    const open = get().currentPage;
    if (!proj) return;
    const result = await get().rescan(proj.path);
    if (!open || !open.path || !result) return;
    const stillThere =
      result.pages.some((p) => p.path === open.path) ||
      result.components.some((c) => c.path === open.path) ||
      result.layouts.some((l) => l.path === open.path);
    if (stillThere) {
      const rf = await pageRepo.read(open.path);
      const fresh = rf.ok && isPageReadResult(rf.value) ? rf.value : null;
      if (!fresh) return;
      deps.setPageState({ ...fresh, dirty: false, path: open.path });
      deps.setSelectedId(null);
      deps.dropPageHistory();
    } else {
      const next = result.pages[0] || null;
      set({ editStack: next ? [{ ...next, kind: 'page' }] : [] });
      if (next) await get().openFile({ ...next, kind: 'page' });
      else {
        set({ currentPage: null });
        deps.setPageState(null);
        deps.setSelectedId(null);
      }
    }
    deps.setRefreshKey((k) => k + 1);
  },

  async closeComponent() {
    const { editStack } = get();
    if (editStack.length < 2) return;
    const next = editStack.slice(0, -1);
    set({ editStack: next });
    const top = next[next.length - 1];
    if (top) await get().openFile(top);
  },
}));

// Compositor render selectors (#692). Each returns a primitive or the store's
// own reference so Zustand's default === does not false-fire.
export const selectProject = (s: PageStore) => s.project;
export const selectScan = (s: PageStore) => s.scan;
export const selectProjectClasses = (s: PageStore) => s.projectClasses;
export const selectCurrentPage = (s: PageStore) => s.currentPage;
export const selectEditStack = (s: PageStore) => s.editStack;
export const selectDynamicPaths = (s: PageStore) => s.dynamicPaths;
export const selectInjectedRoutes = (s: PageStore) => s.injectedRoutes;
export const selectCollectionSamples = (s: PageStore) => s.collectionSamples;
export const selectCollections = (s: PageStore) => s.collections;
export const selectDynamicIndex = (s: PageStore) => s.dynamicIndex;
export const selectDynamicError = (s: PageStore) => s.dynamicError;

// ---------------------------------------------------------------------------
// Companion effects hook (file-watcher + collections)
// ---------------------------------------------------------------------------

export type PageStoreEffectsDeps = {
  setPageState: (s: EditorPageState | null) => void;
  setSelectedId: (id: string | null) => void;
  pageStateRef: React.MutableRefObject<{ pageState: EditorPageState | null; currentPage: CurrentPage | null }>;
};

export function usePageStoreEffects(deps: PageStoreEffectsDeps) {
  const { setPageState, setSelectedId, pageStateRef } = deps;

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
      const affectsPage =
        files.includes(page.path || '') ||
        files.some((f: string) => f.toLowerCase().endsWith('.html'));
      if (!affectsPage) return;

      // Current page deleted externally.
      if (!scanResult.pages.some((p) => p.path === page.path)) {
        usePageStore.setState({ currentPage: null });
        setPageState(null);
        setSelectedId(null);
        return;
      }

      // Hot-reload the current page's model unless the user has unsaved edits.
      if (state?.dirty) return;
      if (!page.path) return;

      const rr = await pageRepo.read(page.path);
      if (!rr.ok || !isPageReadResult(rr.value)) return;
      const result = rr.value;
      if (!result.editable || !result.model || !state?.model) {
        setPageState({ ...result, dirty: false, path: page.path });
        setSelectedId(null);
        return;
      }

      // Re-select the node at the same tree position (ids regenerate).
      const selId = useSelectionStore.getState().selectedId;
      let nextSelected = selId;
      if (selId && selId !== 'layout' && selId !== 'frontmatter') {
        const trail = pathOfNode(state.model.nodes, selId);
        nextSelected = trail
          ? (nodeAtPath(result.model.nodes, trail)?.id ?? null)
          : null;
      }
      setPageState({ ...result, dirty: false, path: page.path });
      setSelectedId(nextSelected);
    });
    return off;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // CollectionSamples reset effect: clear on project path change
  useEffect(() => {
    const project = usePageStore.getState().project;
    void project; // force subscription through the hook
    usePageStore.setState({ collectionSamples: {} });
    // We use the project path as the dep by subscribing via the store selector
    // in the outer effect; here we just need a stable function reference.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (!isRecord(c) || typeof c['name'] !== 'string') continue;
    const entry: CollectionInfo = { name: c['name'] as string };
    if (typeof c['count'] === 'number') entry.count = c['count'] as number;
    cols.push(entry);
  }
  return cols;
}
