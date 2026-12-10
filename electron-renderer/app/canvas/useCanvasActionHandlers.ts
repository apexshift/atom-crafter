// consumer: canvas action handlers hook — insertItem, insertTargetFor, createComponentFromSelection, createBlankComponent, onSelectPath.
// Owns click dispatch, insert target resolution, and component extraction.
// Input contract: { applyMutation, showToast, propsNeededFor, pageState }.
// All store reads happen inside callbacks via .getState() so they read the
// value at call time, not at render time.

import { useCallback, useRef } from 'react';
import { anchorId, useSelectionStore } from '../../client/selection/useSelectionStore';
import { usePageStore, filePathOf, drillInEntry, type EditStackEntry } from '../../client/page/usePageStore';
import { useWorkspaceStore } from '../../client/workspace/useWorkspaceStore';
import { canvasClickAction } from './canvasClick';
import {
  insertNode,
  insertComponent,
  insertAstroAsset,
  replaceWithComponent,
  type Node,
  type PageModel,
  type ImportPaths,
  type MoveTarget,
  type Toast,
} from '../../../engine/page/pageModel';
import {
  insertTargetFor as placeInsert,
  type InsertItem,
} from '../../../engine/drag/insertTarget.js';
import type { InsertSearchItem } from '../../primitives/ui/InsertSearch.tsx';
import type { ApplyMutation, EditorPageState } from '../../features/pages/usePageModel';
import { describeNode, usesPageScope } from '../../../engine/page/pageModelQueries.js';
import { ipc } from '../../platform/ipc';
import { pageRepo } from '../../platform/pageRepo';
import { convertUndoFor, type UndoExtender } from './convertUndo.ts';
import { childrenOf, isParent, nodeNoun } from '../../../engine/page/node';

// ---------------------------------------------------------------------------
// Module-level helpers
// ---------------------------------------------------------------------------

let _hid = 5000;
function newId() {
  return `ch${_hid++}`;
}

// HTML elements that can never have children.
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const LOREM =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Suspendisse varius ' +
  'enim in eros elementum tristique. Duis cursus, mi quis viverra ornare, eros ' +
  'dolor interdum nulla, ut commodo diam libero vitae erat. Aenean faucibus nibh ' +
  'et justo cursus id rutrum lorem imperdiet. Nunc ut sem vitae risus tristique ' +
  'posuere.';

const DEFAULT_TEXT: Record<string, string> = {
  h1: 'Heading',
  h2: 'Heading',
  h3: 'Heading',
  h4: 'Heading',
  h5: 'Heading',
  h6: 'Heading',
  p: LOREM,
};

function findNodeById(
  nodes: Node[] | null | undefined,
  id: string,
): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (isParent(node) && Array.isArray(node.children)) {
      const found: Node | null = findNodeById(node.children, id);
      if (found) return found;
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
    list = childrenOf(node) || [];
  }
  return node;
}

function trailOf(p: string): number[] {
  return String(p).split('|').pop()!.split('.').map(Number);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === 'object';
}

type CreatedComponent = {
  path: string;
  rel?: string;
  name?: string;
  [key: string]: unknown;
};

function isCreatedComponent(value: unknown): value is CreatedComponent {
  return isRecord(value) && typeof value.path === 'string';
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type CanvasActionHandlersDeps = {
  applyMutation: ApplyMutation;
  showToast: (msg: string, kind?: string) => void;
  propsNeededFor: (model: PageModel, node: Node) => string[];
  /** Current page state from usePageModel — stored in a ref inside the hook
   *  so callbacks always see the latest value. */
  pageState: EditorPageState;
  /** Open a prepared component entry (compositor passes with explicit deps). */
  openFile: (entry: EditStackEntry) => Promise<boolean>;
  /** Close the top component and return to the parent (compositor passes with explicit deps). */
  closeComponent: () => Promise<void>;
};

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useCanvasActionHandlers({
  applyMutation,
  showToast,
  propsNeededFor,
  pageState,
  openFile,
  closeComponent,
}: CanvasActionHandlersDeps) {
  // pageState is not in a Zustand store; keep a ref so callbacks always read
  // the current value without being recreated on every render.
  const pageStateRef = useRef<EditorPageState>(pageState);
  pageStateRef.current = pageState;

  // ---- Internal: resolve the import path for a component file ----
  const resolveImportPath = useCallback(
    async (targetPath: string): Promise<ImportPaths> => {
      const { currentPage, project } = usePageStore.getState();
      const pagePath = filePathOf(currentPage);
      if (!pagePath) throw new Error('No page open');
      const pr = await pageRepo.importPathFor({
        pagePath,
        targetPath,
        projectPath: project?.path,
      });
      if (!pr.ok) throw new Error(pr.error.message);
      return {
        relative: pr.value.relative,
        ...(pr.value.srcRelative != null
          ? { srcRelative: pr.value.srcRelative }
          : {}),
      };
    },
    [],
  );

  // ---- Internal: open a component file for editing ----
  const openComponent = useCallback(
    async (
      name: string,
      hostPath: string | null | undefined,
      hostOcc = 0,
      filePath: string | null = null,
    ) => {
      const { scan, project, currentPage } = usePageStore.getState();
      const model = pageStateRef.current?.model;

      const spec = (model?.imports || []).find((i) => i.name === name)?.path;
      let comp: { name: string; path: string } | null = null;

      if (filePath) {
        comp =
          scan.components.find((c) => c.path === filePath) ||
          scan.layouts.find((l) => l.path === filePath) || {
            name,
            path: filePath,
          };
      }
      const fromFile = filePathOf(currentPage);
      if (!comp && spec && fromFile) {
        if (!project) return;
        const resolveResult = await ipc.project.resolveImport({
          projectPath: project.path,
          fromFile,
          spec,
        });
        const file =
          resolveResult.ok &&
          isRecord(resolveResult.value) &&
          typeof resolveResult.value.path === 'string'
            ? resolveResult.value.path
            : null;
        if (file && /\.astro$/i.test(file)) {
          comp = {
            name: (file.split('/').pop() || name).replace(/\.astro$/i, ''),
            path: file,
          };
        } else if (file) {
          showToast(
            `<${name}> is a ${file.split('.').pop()} component — edit it in code.`,
            'error',
          );
          return;
        }
      }
      comp =
        comp ||
        scan.components.find((c) => c.name === name) ||
        scan.layouts.find((l) => l.name === name) ||
        null;
      if (!comp) {
        showToast(`Can't find a file for <${name}>.`, 'error');
        return;
      }
      const hostNode = hostPath
        ? nodeAtPath(
            model?.nodes || [],
            (String(hostPath).split('|').pop() || '0').split('.').map(Number),
          )
        : null;
      const entry = drillInEntry(usePageStore.getState().editStack, comp, {
        hostPath,
        hostOcc,
        hostIsLayout: hostNode?.id === 'layout',
      });
      const opened = await openFile(entry);
      if (!opened) return;
      usePageStore.setState((s) => ({
        editStack: s.editStack.some((e) => e.path === comp!.path)
          ? s.editStack
          : [...s.editStack, entry],
      }));
    },
    [showToast, openFile],
  );

  // ---- Internal: add a named component to the page ----
  const addComponent = useCallback(
    async (componentName: string, target: MoveTarget) => {
      const { getInsertables, currentPage } = usePageStore.getState();
      const insertables = getInsertables();
      const comp = insertables.find((c) => c.name === componentName);
      const page = currentPage;
      if (!comp || !page || !comp.path) return;
      const paths = await resolveImportPath(comp.path);
      let nodeId: string | null = null;
      applyMutation(
        (model) => {
          const result = insertComponent(model, {
            name: comp.name,
            target,
            importPaths: paths,
            slots: comp.slots,
            slotText: !!comp.slotText,
          });
          nodeId = result.nodeId ?? null;
          return result;
        },
        { label: `Insert ${comp.name}`, immediate: true },
      );
      if (nodeId) useSelectionStore.getState().setSelectedId(nodeId);
    },
    [resolveImportPath, applyMutation],
  );

  // ---- Exposed: where a new node goes ----
  const insertTargetFor = useCallback(
    (
      model: PageModel,
      selId: string | null | undefined,
      item: InsertItem | InsertSearchItem,
    ) => {
      const insertables = usePageStore.getState().getInsertables();
      let insertItemArg: InsertItem = null;
      if (
        item != null &&
        item.type === 'component' &&
        typeof item.name === 'string'
      ) {
        insertItemArg = { type: 'component', name: item.name };
      } else if (item != null && item.type === 'element') {
        const tag =
          'tag' in item && typeof item.tag === 'string' ? item.tag : null;
        if (tag) insertItemArg = { type: 'element', tag };
      }
      return placeInsert(model, selId, insertItemArg, insertables);
    },
    [],
  );

  // ---- Exposed: insert a node or component from the insert palette ----
  const insertItem = useCallback(
    (item: InsertSearchItem) => {
      useWorkspaceStore.getState().setInsertOpen(false);
      const state = pageStateRef.current;
      if (!state?.editable || !state.model) return;
      const selectedId = anchorId(useSelectionStore.getState().selectedIds);
      const target = insertTargetFor(state.model, selectedId, item);

      if (item.type === 'component') {
        if (typeof item.name === 'string') addComponent(item.name, target);
        return;
      }

      if (item.type === 'astroAsset') {
        let assetId: string | null = null;
        applyMutation(
          (model) => {
            const result = insertAstroAsset(model, {
              name: item.name || 'Image',
              target,
            });
            assetId = result.nodeId ?? null;
            return result;
          },
          { label: `Insert ${item.name || 'Image'}`, immediate: true },
        );
        if (assetId) useSelectionStore.getState().setSelectedId(assetId);
        return;
      }

      const id = newId();
      let node: Node | null = null;
      if (item.type === 'element') {
        const tag = typeof item.tag === 'string' ? item.tag : 'div';
        const defaults: Record<string, string> = DEFAULT_TEXT;
        const placeholder = defaults[tag];
        node = {
          id,
          kind: 'element',
          name: tag,
          props: {},
          children: VOID_ELEMENTS.has(tag)
            ? null
            : placeholder
              ? [{ id: newId(), kind: 'text', value: placeholder }]
              : [],
        };
      } else if (item.type === 'map') {
        node = { id, kind: 'map', head: '[].map((item) => (', children: [] };
      } else if (item.type === 'cond') {
        node = {
          id,
          kind: 'cond',
          op: '&&',
          test: 'true',
          children: [
            { id: newId(), kind: 'branch', name: 'then', children: [] },
          ],
        };
      } else if (item.type === 'comment') {
        node = { id, kind: 'comment', value: ' Comment ' };
      } else if (item.type === 'text') {
        node = { id, kind: 'text', value: 'Text' };
      } else if (item.type === 'expr') {
        node = { id, kind: 'expr', value: '{/* code */}' };
      } else if (item.type === 'doctype') {
        node = { id, kind: 'raw-line', value: '<!doctype html>' };
      } else if (item.type === 'style' || item.type === 'script') {
        node = { id, kind: 'raw', name: item.type, props: {}, inner: '' };
      }
      if (!node) return;
      applyMutation((model) => insertNode(model, node!, target), {
        label: `Insert ${nodeNoun(node)}`,
        immediate: true,
      });
      useSelectionStore.getState().setSelectedId(id);
    },
    [insertTargetFor, addComponent, applyMutation],
  );

  // ---- Exposed: select a node from a canvas click ----
  const onSelectPath = useCallback(
    (p: string | null, info?: { outside?: boolean; shiftKey?: boolean }) => {
      const { currentPage, editStack, project } = usePageStore.getState();
      const model = pageStateRef.current?.model;

      const focusPath =
        currentPage?.kind === 'component' ? currentPage.focusPath : null;
      const top = editStack.length > 1 ? editStack[editStack.length - 1] : null;
      const editedRel =
        top?.path && project?.path
          ? top.path.replace(project.path + '/', '')
          : null;

      const reveal = (node: Node | null | undefined) => {
        if (!node) return;
        const store = useSelectionStore.getState();
        if (info?.shiftKey) store.toggleSelectedId(node.id);
        else store.setSelectedId(node.id);
        useWorkspaceStore.getState().setView('manager', 'structure');
        store.setRevealTick((t) => t + 1);
      };

      const { kind } = canvasClickAction({
        path: p,
        outside: !!info?.outside,
        focusPath: focusPath ?? null,
        scope: editedRel ? `${editedRel}|` : '',
      });

      if (kind === 'nothing') return;
      if (kind === 'close') {
        void closeComponent();
        return;
      }
      if (kind === 'layout') {
        reveal(model && findNodeById(model.nodes, 'layout'));
        return;
      }
      if (p && model) reveal(nodeAtPath(model.nodes, trailOf(p)));
    },
    [],
  );

  // ---- Exposed: extract selected element into its own component file ----
  const createComponentFromSelection = useCallback(
    async (
      name: string,
      { withProps = true, folder }: { withProps?: boolean; folder?: string } = {},
    ) => {
      const { currentPage, project } = usePageStore.getState();
      const model = pageStateRef.current?.model;
      const selectedId = anchorId(useSelectionStore.getState().selectedIds);
      const node =
        model && selectedId ? findNodeById(model.nodes, selectedId) : null;
      const pagePath = filePathOf(currentPage);
      if (!pagePath || !model || !node) return;
      const props = withProps ? propsNeededFor(model, node) : [];
      const cr = await ipc.component.create({
        projectPath: project?.path,
        pagePath,
        name,
        nodes: [node],
        imports: model.imports || [],
        props,
        ...(folder ? { folder } : {}),
      });
      if (!cr.ok) {
        showToast(cr.error.message, 'error');
        return;
      }
      if (!isCreatedComponent(cr.value)) {
        showToast("Couldn't create that component.", 'error');
        return;
      }
      const created = cr.value;
      const pr = await pageRepo.importPathFor({
        pagePath,
        targetPath: created.path,
        projectPath: project?.path,
      });
      const paths: ImportPaths | null = pr.ok
        ? {
            relative: pr.value.relative,
            ...(pr.value.srcRelative != null
              ? { srcRelative: pr.value.srcRelative }
              : {}),
          }
        : null;
      let newNodeId: string | null = null;
      applyMutation(
        (m) => {
          const result = replaceWithComponent(m, {
            nodeId: node.id,
            name,
            props,
            importPaths: paths,
          });
          newNodeId = result.newNodeId ?? null;
          return result;
        },
        {
          label: `Convert ${describeNode(model, node.id)} to component ${name}`,
          immediate: true,
          extendUndo: convertUndoFor(created, { name, hostPath: pagePath, projectPath: project?.path, showToast }),
        },
      );
      if (newNodeId) useSelectionStore.getState().setSelectedId(newNodeId);
      if (project) await usePageStore.getState().rescan(project.path);
      const stranded = usesPageScope(node) && !props.length;
      showToast(
        stranded
          ? `Created ${created.rel} — it reads page data, so it will need props.`
          : props.length
            ? `Created ${created.rel} with ${props.length} prop${props.length === 1 ? '' : 's'}.`
            : `Created ${created.rel}`,
      );
    },
    [applyMutation, propsNeededFor, showToast],
  );

  // ---- Exposed: create a blank component and open it immediately ----
  const createBlankComponent = useCallback(
    async (name: string, options?: { folder?: string }) => {
      const { currentPage, project } = usePageStore.getState();
      const folder = options?.folder;
      const cr = await ipc.component.create({
        projectPath: project?.path,
        pagePath: filePathOf(currentPage) ?? undefined,
        name,
        blank: true,
        ...(folder ? { folder } : {}),
      });
      if (!cr.ok) {
        showToast(cr.error.message, 'error');
        return;
      }
      if (!isCreatedComponent(cr.value)) {
        showToast("Couldn't create that component.", 'error');
        return;
      }
      const created = cr.value;
      const freshScan = project
        ? await usePageStore.getState().rescan(project.path)
        : null;

      const model = pageStateRef.current?.model;
      const page = usePageStore.getState().currentPage;
      const freshInsertables = freshScan
        ? [...(freshScan.components ?? []), ...(freshScan.layouts ?? [])]
        : null;
      const comp = freshInsertables?.find((c) => c.name === name);
      if (page && model && comp?.path) {
        const selectedId = anchorId(useSelectionStore.getState().selectedIds);
        const selNode = selectedId ? findNodeById(model.nodes, selectedId) : null;
        const selComp =
          selNode?.kind === 'component'
            ? freshInsertables?.find(
                (c) => c.name === selNode.name,
              )
            : null;
        const hasDefaultSlot = (
          selComp?.slots ?? []
        ).includes('default');
        const target: MoveTarget =
          selNode && hasDefaultSlot
            ? {
                parentId: selNode.id,
                index: childrenOf(selNode)?.length ?? 0,
              }
            : { parentId: null, index: model.nodes.length };
        const paths = await resolveImportPath(comp.path);
        let nodeId: string | null = null;
        applyMutation(
          (m) => {
            const result = insertComponent(m, {
              name: comp.name,
              target,
              importPaths: paths,
              slots: comp.slots,
              slotText: false,
            });
            nodeId = result.nodeId ?? null;
            return result;
          },
          { label: `Insert ${comp.name}`, immediate: true },
        );
        if (nodeId) useSelectionStore.getState().setSelectedId(nodeId);
      }

      await openComponent(name, undefined, 0, created.path);
      showToast(
        `Created ${typeof created.rel === 'string' ? created.rel : name}`,
      );
    },
    [openComponent, showToast, resolveImportPath, applyMutation],
  );

  const createComponentFolder = useCallback(
    async (dir: string) => {
      const project = usePageStore.getState().project;
      if (!project) return;
      const cr = await ipc.component.createFolder({ projectPath: project.path, dir });
      if (!cr.ok) {
        showToast(cr.error.message, 'error');
        return;
      }
      await usePageStore.getState().rescan(project.path);
    },
    [showToast],
  );

  return {
    onSelectPath,
    insertItem,
    insertTargetFor,
    createComponentFromSelection,
    createBlankComponent,
    createComponentFolder,
  };
}
