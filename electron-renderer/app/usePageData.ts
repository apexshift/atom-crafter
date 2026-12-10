// consumer: editor session — dev-server data the page binds against (#706)
//
// While the dev server runs, the editor asks it for what a page's
// frontmatter can see: integration-injected routes, the entries a dynamic
// route renders, and sample entries from content collections in scope.
// Bindings in the inspector read these through `bindContext`.

import { useEffect } from "react";
import { ipc } from "../platform/ipc";
import { pageRepo } from "../platform/pageRepo";
import { usePageStore, filePathOf, routeOf, type DynamicEntry } from "../client/page/usePageStore";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import {
  removeDeadQueries,
  ensureCollectionQuery as ensureCollectionQueryModel,
  type PageModel,
} from "../../engine/page/pageModel";
import type { ApplyMutation } from "../features/pages/usePageModel";
import {
  autoQueryName,
  collectionsInScope,
  namesInScope,
  referencesInScope,
  QUERY_MARK,
} from "../../engine/page/dataSuggest.js";
import type { LoopContext } from "./sessionInspectorView.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

const sampleOf = (r: { ok: boolean; value?: unknown }): unknown =>
  r.ok && isRecord(r.value) ? (Reflect.get(r.value, "entry") ?? null) : null;

export type PageDataDeps = {
  /** The page model as loaded (editable or not) — its frontmatter decides what is in scope. */
  pageModel: PageModel | null | undefined;
  /** The editable model, or null when the page is read-only. */
  model: PageModel | null | undefined;
  applyMutation: ApplyMutation;
  loopContext: LoopContext | null;
  /** Props the drilled-in component instance was rendered with. */
  instanceProps: unknown;
  /** Declared prop schema of the component being edited, when it is one. */
  propsSchema: unknown;
};

export function usePageData({ pageModel, model, applyMutation, loopContext, instanceProps, propsSchema }: PageDataDeps) {
  const devUrl = useWorkspaceStore((s) => s.devUrl);
  const devStatus = useWorkspaceStore((s) => s.devStatus);
  const project = usePageStore((s) => s.project);
  const currentPage = usePageStore((s) => s.currentPage);
  const editStack = usePageStore((s) => s.editStack);
  const pageCount = usePageStore((s) => s.scan.pages.length);
  const dynamicPaths = usePageStore((s) => s.dynamicPaths);
  const dynamicIndex = usePageStore((s) => s.dynamicIndex);
  const collectionSamples = usePageStore((s) => s.collectionSamples);
  const collections = usePageStore((s) => s.collections);
  const extraFrontmatter = pageModel?.extraFrontmatter;

  // Injected routes
  useEffect(() => {
    if (!project || devStatus !== "on") {
      usePageStore.getState().setInjectedRoutes([]);
      return;
    }
    let live = true;
    ipc.project.injectedRoutes({ projectPath: project.path }).then((r: { ok: boolean; value?: unknown }) => {
      if (!live) return;
      const raw = r.ok && isRecord(r.value) ? r.value["routes"] : null;
      usePageStore.getState().setInjectedRoutes(
        Array.isArray(raw)
          ? raw.filter((x): x is { route: string; from?: string } => isRecord(x) && typeof x["route"] === "string")
          : [],
      );
    });
    return () => { live = false; };
  }, [project, devStatus, pageCount]);

  // Dynamic paths
  useEffect(() => {
    const entry = editStack[0] || currentPage;
    const route = routeOf(entry);
    const pagePath = filePathOf(entry);
    if (!project || !pagePath || !route?.includes("[") || devStatus !== "on" || !devUrl) {
      usePageStore.getState().setDynamicPaths([]);
      return undefined;
    }
    let live = true;
    pageRepo
      .dynamicPaths({ projectPath: project.path, pagePath, devUrl })
      .then((r) => {
        if (!live) return;
        if (!r.ok) { usePageStore.getState().setDynamicPaths([]); return; }
        const entries: DynamicEntry[] = r.value.entries;
        usePageStore.getState().setDynamicPaths(entries);
        usePageStore.getState().setDynamicIndex((i) => (i < entries.length ? i : 0));
        usePageStore.getState().setDynamicError(r.value.error || null);
      });
    return () => { live = false; };
  }, [project, editStack, currentPage, devStatus, devUrl, extraFrontmatter]);

  // Collection samples
  useEffect(() => {
    if (!devUrl || devStatus !== "on") return undefined;
    const frontmatter = extraFrontmatter || "";
    const props = currentPage?.kind === "component" ? null : dynamicPaths[dynamicIndex]?.props || null;
    const wanted = [
      ...collectionsInScope(frontmatter).map((name) => ({ key: name, name })),
      ...referencesInScope(frontmatter, props).map((r) => ({ key: r.key, name: r.collection, id: r.id })),
    ].filter((w) => !(w.key in collectionSamples));
    if (!wanted.length) return undefined;
    let live = true;
    Promise.all(
      wanted.map((w) =>
        ipc.content
          .sampleEntry({ devUrl, name: w.name, ...("id" in w && w.id != null ? { id: w.id } : {}) })
          .then((r: { ok: boolean; value?: unknown }) => [w.key, sampleOf(r)]),
      ),
    )
      .then((pairs) => {
        if (live)
          usePageStore.setState((s) => ({
            collectionSamples: { ...s.collectionSamples, ...Object.fromEntries(pairs) },
          }));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [extraFrontmatter, devUrl, devStatus, collectionSamples, dynamicPaths, dynamicIndex, currentPage]);

  // Dead query pruning — a generated collection query nothing reads any more.
  useEffect(() => {
    const current = pageModel;
    if (!current?.extraFrontmatter?.includes(QUERY_MARK)) return undefined;
    const timer = setTimeout(() => {
      const focused = document.activeElement;
      if (focused?.closest?.(".props-field, .rich-content, .bind-input, .expr-input, .attr-editor")) return;
      const peek = removeDeadQueries(current);
      if (peek.model === current) return;
      applyMutation((m) => removeDeadQueries(m), { label: "Remove unused query" });
    }, 2000);
    return () => clearTimeout(timer);
  }, [pageModel, applyMutation]);

  const requestCollectionSample = (name: string) => {
    if (!name || !devUrl || devStatus !== "on") return;
    if (name in collectionSamples) return;
    usePageStore.setState((s) => ({ collectionSamples: { ...s.collectionSamples, [name]: null } }));
    ipc.content.sampleEntry({ devUrl, name }).then((r: { ok: boolean; value?: unknown }) =>
      usePageStore.setState((s) => ({
        collectionSamples: { ...s.collectionSamples, [name]: sampleOf(r) },
      })),
    );
  };

  const ensureCollectionQuery = (collection: string) => {
    if (!model) return autoQueryName(collection, namesInScope("", []));
    const peek = ensureCollectionQueryModel(model, collection);
    if (peek.model !== model) applyMutation((m) => ensureCollectionQueryModel(m, collection), {
      label: `Add query ${collection}`,
    });
    return peek.name;
  };

  const dynamicEntry = dynamicPaths[dynamicIndex] || null;
  const bindContext = loopContext && {
    ...loopContext,
    propsSample: currentPage?.kind === "component" ? instanceProps : dynamicEntry?.props || null,
    propsSchema,
    collectionSamples,
    collections,
    onNeedSample: requestCollectionSample,
    ensureQuery: ensureCollectionQuery,
    entryNav:
      dynamicPaths.length > 1
        ? {
            index: dynamicIndex,
            count: dynamicPaths.length,
            label: typeof dynamicEntry?.label === "string" ? dynamicEntry.label : "",
            onStep: (dir: number) =>
              usePageStore.getState().setDynamicIndex((i) => (i + dir + dynamicPaths.length) % dynamicPaths.length),
          }
        : undefined,
  };

  return { bindContext };
}
