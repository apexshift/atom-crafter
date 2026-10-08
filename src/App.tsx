import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import WelcomeScreen from "./panels/WelcomeScreen.jsx";
import PagesPanel from "./panels/PagesPanel.jsx";
import PalettePanel from "./panels/PalettePanel.jsx";
import LayoutsPanel from "./panels/LayoutsPanel.jsx";
import StructurePanel from "./panels/StructurePanel.jsx";
import {
  isInlineRun,
  noteIndexAbove,
  noteText,
  noteValue,
  selectionAfterDelete,
} from "./drag/treeSelection.js";
import { canvasClickAction } from "./canvas/canvasClick.js";
import {
  liveClassesById as classesByNodeId,
  rendersOwnElement,
} from "./class/liveClasses.js";
import { setSoundEnabled, clickNote } from "./ui/sound.js";
import {
  createPreviewWatch,
  type PreviewProbeResult,
} from "./shell/previewRecovery.js";
import { tellCanvas } from "./canvas/canvasQuery.js";
import PropsPanel from "./panels/PropsPanel.tsx";
import ComponentPropertiesPanel from "./panels/ComponentPropertiesPanel.tsx";
import StylePanel from "./panels/StylePanel.jsx";
import PreviewPane from "./panels/PreviewPane.jsx";
import GitChip from "./panels/GitChip.jsx";
import HistoryPanel, { relativeTime } from "./panels/HistoryPanel.jsx";
import { ConfirmHost, confirmDialog } from "./ui/ConfirmDialog.jsx";
import {
  mergeBranchAction,
  deleteBranchAction,
  tidyUp,
} from "./git/gitActions.js";
import { leaveChangesAndSwitch, commitThenSwitch } from "./git/branchSwitch.ts";
import MergeConflictModal from "./panels/MergeConflictModal.tsx";
import SwitchBranchModal from "./panels/SwitchBranchModal.tsx";
import Panel from "./ui/Panel.tsx";
import Button from "./ui/Button.tsx";
import { railGroups } from "./ui/managerGroups.ts";
import { inspectorRailGroups } from "./ui/inspectorGroups.ts";
import { usePanelStore, selectPanelView } from "./store/panels.ts";
import {
  PROP_SCHEMA_TAB,
  onPropSchemaGateEnter,
  onPropSchemaGateLeave,
} from "./panels/propSchemaGate.ts";
import CodeWindow from "./ui/CodeWindow.jsx";
import PageSwitcher from "./ui/PageSwitcher.jsx";
import DynamicPicker from "./ui/DynamicPicker.jsx";
import {
  ASTRO_ASSETS,
  astroAsset as astroAssetDef,
} from "./asset/astroAssets.js";
import InsertSearch from "./ui/InsertSearch.jsx";
import ShortcutsPanel from "./panels/ShortcutsPanel.tsx";
import ToursMenu from "./ui/ToursMenu.tsx";
import CoachMark from "./ui/CoachMark.tsx";
import { localTourCompletionStore } from "./tours/tourCompletion.ts";
import { TOURS, BY_ID as TOUR_BY_ID, type TourStep } from "../shared/tours/tours.ts";
import { resolveStep, isFirstLaunch } from "./tours/tourEngine.ts";
import AssetsPanel from "./panels/AssetsPanel.jsx";
import CmsPanel from "./panels/CmsPanel.jsx";
import CmsView from "./panels/CmsView.jsx";
import ContentView from "./panels/ContentView.jsx";
import VariablesPanel from "./panels/VariablesPanel.jsx";
import FrameworkPanel from "./panels/FrameworkPanel.jsx";
import VariablesView from "./panels/VariablesView.jsx";
import {
  getElementSchema,
  GLOBAL_ATTRS,
  HTML_TAGS,
  VOID_TAGS,
  canContainTag,
} from "./schema/elementSchemas.js";
import {
  insertTargetFor as placeInsert,
  type InsertItem,
} from "./drag/insertTarget.js";
import type { InsertSearchItem } from "./ui/InsertSearch.tsx";
import type { CollectionInfo } from "./page/dataSuggest.js";
import { isInlineOnly } from "./ui/RichContent.jsx";
import { onAssetRequest, clearAssetRequest } from "./asset/assetPick.js";
import { isDataBound } from "./component-model/bindings.js";
import { thenBranch } from "./git/branches.js";
import { keepsSlot } from "./component-model/slotAttr.js";
import { namesUsedIn, neededFrontmatter } from "./page/frontmatterMove.js";
import { namesIn } from "./class/classAttr.js";
import { toComponentName } from "./component-model/componentName.js";
import { resolveInstanceProps } from "./component-model/instanceProps.js";
import { propsForExtraction } from "./component-model/extractProps.js";
import TerminalDock from "./panels/TerminalDock.jsx";
import CodeDock from "./panels/CodeDock.jsx";
import {
  AnimationsInspector,
  AnimationsTimeline,
  useAnimations,
} from "./prototypes/animations/boundary.ts"; // PROTOTYPE (throwaway)
import { cleanError, stripAnsi } from "./shell/cleanError.js";
import { usePageModel, type EditorPageState } from "./page/usePageModel";
import type { GitInfo, GitResolveMergeRequest, PageReadResult } from "./ipc/ipc";
import type { Breakpoint } from "./breakpoints/breakpointEditing.ts";
import type {
  WireConflictResult,
  WireMergeClash,
  ConflictChoices,
} from "./panels/gitConflictModel.ts";
import type { MergeConflictPayload } from "./git/gitActions.js";
import type { AssetPickRequest } from "./asset/assetPick.ts";
import type {
  ScanPage,
  ScanLayout,
  InjectedRoute,
} from "./panels/PagesPanel.tsx";
import type {
  PaletteComponent,
  ComponentUsageResult,
} from "./panels/PalettePanel.tsx";
import type { SpacingBand } from "./canvas/spacingBands.ts";
import {
  localDockHeightStore,
  readDockHeight,
  writeDockHeight,
} from "./shell/bottomDockHeight.ts";
import { editTargetChrome } from "./code-dock/codeDockEditTarget.ts";
import {
  matchEvent,
  commandIsActive,
  MODAL_SELECTOR,
} from "./shortcuts/matcher";
import { isInTextField } from "./shortcuts/focus-context";
import { AppModeContext } from "./shortcuts/appModeContext";
import ShortcutTooltip from "./shortcuts/ShortcutTooltip.tsx";
import Tooltip, { FloatingDelayGroup } from "./ui/Tooltip.tsx";
import {
  TOOLTIP_CLOSE_DELAY,
  TOOLTIP_OPEN_DELAY,
  TOOLTIP_WARMUP_MS,
} from "./shortcuts/tooltipTimings.ts";
import { BY_ID } from "../shared/shortcuts/registry.ts";
import {
  insertNode,
  insertComponent,
  insertAstroAsset,
  replaceWithComponent,
  pasteSubtree,
  stripBindingsAt,
  addClass,
  setSrcAssetProp,
  removeDeadQueries,
  ensureCollectionQuery as ensureCollectionQueryModel,
  serializeImportLines,
  type Node,
  type PageModel,
  type Insertable,
  type Toast as PageToast,
  type ImportPaths,
  type PropValue,
  type MoveTarget,
} from "./page/pageModel";
import { ipc } from "./ipc/ipc";
import { DEFAULT_BREAKPOINTS } from "../shared/breakpoints.ts";
import {
  deleteBreakpoint,
  pauseBreakpoint,
  setBaseBreakpoint,
} from "./breakpoints/breakpointEditing.ts";
import {
  measureDeleteImpact,
  runDeleteBreakpoint,
  runPauseToggle,
  runSetBase,
} from "./breakpoints/runBreakpointAction.ts";
import { elementLabel } from "./class/classNames.js";
import { unlinkComponent, type UnlinkResult } from "./page/unlinkComponent.ts";
import { installIframeDismissBridge } from "./ui/iframeDismissBridge.js";
import {
  autoQueryName,
  collectionsInScope,
  findImportOf,
  namesInScope,
  queriesInScope,
  QUERY_MARK,
  referencesInScope,
} from "./page/dataSuggest.js";
import {
  PreviewIcon,
  RefreshIcon,
  ExternalIcon,
  ChevronLeftIcon,
  ElementComponentIcon,
  TerminalIcon,
  CodeIcon,
  PlayIcon,
  ComponentPropertiesIcon,
  CompassIcon,
  KeyboardIcon,
} from "./icons/index.ts";

// ---------------------------------------------------------------------------
// App-local types (pragmatic shapes for root typecheck)
// ---------------------------------------------------------------------------

type ProjectRef = { path: string; name: string };

type AppSpacingHover = {
  kind: "padding" | "margin" | "gap";
  sides?: readonly string[] | null;
  labels?: Record<string, string>;
};

type AppCrumb = { id: string; label: string };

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

type ProjectScan = {
  pages: ScanPage[];
  layouts: ScanLayoutEntry[];
  components: ScanComponent[];
  pageFolders?: string[];
  trailingSlash?: string;
  [key: string]: unknown;
};

type TypedPageReadResult = PageReadResult & { model?: PageModel };

function isPageReadResult(value: unknown): value is TypedPageReadResult {
  if (!value || typeof value !== "object") return false;
  return typeof Reflect.get(value, "editable") === "boolean";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value != null && typeof value === "object";
}

function asHostModel(
  value: unknown,
):
  | { nodes?: import("./style-panel/lib/host.ts").HostNode[] }
  | null
  | undefined {
  if (value == null) return value;
  if (!isRecord(value)) return null;
  return value as { nodes?: import("./style-panel/lib/host.ts").HostNode[] };
}

function asPropsNode(
  value: unknown,
): import("./panels/PropsPanel.tsx").PropsNode | null | undefined {
  if (value == null) return value;
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.kind !== "string")
    return null;
  const node: import("./panels/PropsPanel.tsx").PropsNode = {
    id: value.id,
    kind: value.kind,
  };
  if (typeof value.name === "string") node.name = value.name;
  if (typeof value.value === "string") node.value = value.value;
  if (typeof value.test === "string") node.test = value.test;
  if (typeof value.head === "string") node.head = value.head;
  if (typeof value.astroAsset === "boolean") node.astroAsset = value.astroAsset;
  if (isRecord(value.props))
    node.props =
      value.props as import("./panels/PropsPanel.tsx").PropsNode["props"];
  if (Array.isArray(value.children))
    // eslint-disable-next-line local/no-unvalidated-assertion
    node.children = (value.children as unknown[])
      .map(asPropsNode)
      .filter(
        (n): n is NonNullable<ReturnType<typeof asPropsNode>> => n != null,
      ) as import("./panels/PropsPanel.tsx").PropsNode["children"];
  return node;
}

function asBindCtx(
  value: unknown,
): import("./panels/propBindings.tsx").BindCtx | undefined {
  if (value == null) return undefined;
  if (!isRecord(value)) return undefined;
  return value as import("./panels/propBindings.tsx").BindCtx;
}

type NodeClipboard = {
  node: Node;
  vars: string[];
  frontmatter?: string;
  imports?: PageModel["imports"];
  pagePath?: string | null;
};

type ComponentUsage = ComponentUsageResult;

type CreatedComponent = {
  path: string;
  rel?: string;
  name?: string;
  [key: string]: unknown;
};

function isCreatedComponent(value: unknown): value is CreatedComponent {
  return isRecord(value) && typeof value.path === "string";
}

function isComponentUsage(value: unknown): value is ComponentUsage {
  return (
    value == null ||
    (isRecord(value) && (value.files == null || Array.isArray(value.files)))
  );
}

type EditStackEntry = {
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

type CurrentPage = EditStackEntry;

type ParentList = { list: Node[]; index: number };

type DevDiag = {
  kind?: string;
  nodePath?: string;
  nodeVersion?: string;
  [key: string]: unknown;
};

type CodeWin = {
  kind: "file";
  rel: string;
  title: string;
  language: string;
  area?: string;
  revealLine?: number;
  [key: string]: unknown;
};


type PreviewInfo = {
  url: string;
  subject?: string;
  when?: string | number;
  [key: string]: unknown;
};

type VarsGroup = { file: string; index: number };

type BranchSwitch = { from: string; branch: string; files: string[] };

type NodeStatesMap = {
  hidden?: Iterable<string>;
  inert?: Iterable<string>;
  [key: string]: unknown;
} | null;
type NodeClassesMap = Record<string, string[] | undefined> | null;
type RenderedPathsSet = ReadonlySet<string> | string[] | null;

type PageStateMirror = {
  currentPage: CurrentPage | null;
  pageState: EditorPageState;
};

type ShowToastFn = (msg: string, kind?: PageToast["kind"] | string) => void;

function isWireMergeClash(value: unknown): value is WireMergeClash {
  if (!value || typeof value !== "object") return false;
  return typeof Reflect.get(value, "path") === "string";
}

/** Narrow a merge-conflict IPC payload to the shape MergeConflictModal expects. */
function asWireConflict(
  value: MergeConflictPayload,
): WireConflictResult | null {
  if (value.conflicted !== true) return null;
  if (typeof value.branch !== "string" || typeof value.from !== "string")
    return null;
  const filesUnknown: unknown = Reflect.get(value, "files");
  if (!Array.isArray(filesUnknown)) return null;
  const files: WireMergeClash[] = [];
  for (const item of filesUnknown) {
    if (!isWireMergeClash(item)) return null;
    files.push(item);
  }
  const result: WireConflictResult = {
    ok: false,
    conflicted: true,
    branch: value.branch,
    from: value.from,
    files,
  };
  if (value.deleteAfter === true) result.deleteAfter = true;
  return result;
}

/**
 * The resolve-merge IPC contract types choices as ours/theirs only, but the
 * host also accepts a per-hunk ConflictPick[] (see electron/git/gitBranches.js).
 */
function asResolveMergeChoices(
  choices: ConflictChoices,
): GitResolveMergeRequest["choices"] {
  if (choices == null) throw new Error("Invalid merge choice");
  if (typeof choices !== "object") throw new Error("Invalid merge choice");
  if (Array.isArray(choices)) throw new Error("Invalid merge choice");
  for (const value of Object.values(choices)) {
    if (value === "ours" || value === "theirs") continue;
    if (Array.isArray(value)) continue;
    throw new Error("Invalid merge choice");
  }
  return choices as GitResolveMergeRequest["choices"];
}

function isProjectScan(value: unknown): value is ProjectScan {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.pages) &&
    Array.isArray(value.layouts) &&
    Array.isArray(value.components)
  );
}

function asPageNode(value: unknown): Node | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || typeof value.kind !== "string")
    return null;
  return value as Node;
}

const dockHeightStore = localDockHeightStore();

let idCounter = 1000;
const newId = () => `c${idCounter++}`;

// HTML elements that can never have children.
const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

// Placeholder copy for newly inserted text elements, so they're visible on the
// canvas straight away instead of collapsing to a zero-height box.
const LOREM =
  "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Suspendisse varius " +
  "enim in eros elementum tristique. Duis cursus, mi quis viverra ornare, eros " +
  "dolor interdum nulla, ut commodo diam libero vitae erat. Aenean faucibus nibh " +
  "et justo cursus id rutrum lorem imperdiet. Nunc ut sem vitae risus tristique " +
  "posuere.";
const DEFAULT_TEXT = {
  h1: "Heading",
  h2: "Heading",
  h3: "Heading",
  h4: "Heading",
  h5: "Heading",
  h6: "Heading",
  p: LOREM,
};

// ---------------------------------------------------------------------------
// Tree helpers (model.nodes is a tree of {id, kind, name?, props?, children?})
// ---------------------------------------------------------------------------

function countInstancesOf(
  nodes: Node[] | null | undefined,
  name: string,
): number {
  let n = 0;
  for (const node of nodes || []) {
    if (node.kind === "component" && node.name === name) n++;
    if (Array.isArray(node.children))
      n += countInstancesOf(node.children, name);
  }
  return n;
}

function findNodeById(
  nodes: Node[] | null | undefined,
  id: string,
): Node | null {
  for (const node of nodes || []) {
    if (node.id === id) return node;
    if (Array.isArray(node.children)) {
      const found: Node | null = findNodeById(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

// Returns {list, index} of the array containing the node.
// Whether a subtree reads anything from the file it currently sits in — an
// expression, a conditional, a loop, or a prop written as code. Moved into a
// component, those names aren't in scope any more: `{title}` in a page reads
// the page's `title`, and in Card.astro it reads nothing at all. Not something
// to refuse over (the fix is a prop, and only the author knows its name) but
// very much something to say out loud.
function usesPageScope(node: Node | null | undefined): boolean {
  if (!node || typeof node !== "object") return false;
  if (["expr", "cond", "map", "branch"].includes(node.kind)) return true;
  for (const value of Object.values(node.props || {})) {
    if (value && value.type === "expr") return true;
  }
  return (node.children || []).some(usesPageScope);
}

function findParentList(model: PageModel, id: string): ParentList | null {
  const search = (list: Node[]): ParentList | null => {
    const index = list.findIndex((n: Node) => n.id === id);
    if (index !== -1) return { list, index };
    for (const node of list) {
      if (Array.isArray(node.children)) {
        const found: ParentList | null = search(node.children);
        if (found) return found;
      }
    }
    return null;
  };
  return search(model.nodes);
}

function isDescendantOf(candidateParent: Node, id: string): boolean {
  if (!Array.isArray(candidateParent.children)) return false;
  return (
    !!findNodeById(candidateParent.children, id) || candidateParent.id === id
  );
}

// Position (index trail) of a node in the tree, for re-selecting the
// equivalent node after an external reload regenerates ids.
function pathOfNode(
  nodes: Node[],
  id: string,
  trail: number[] = [],
): number[] | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.id === id) return [...trail, i];
    if (Array.isArray(n.children)) {
      const p: number[] | null = pathOfNode(n.children, id, [...trail, i]);
      if (p) return p;
    }
  }
  return null;
}

// Ancestor chain (root → … → node) for breadcrumbs.
function ancestorChain(
  nodes: Node[],
  id: string,
  trail: Node[] = [],
): Node[] | null {
  for (const node of nodes) {
    if (node.id === id) return [...trail, node];
    if (Array.isArray(node.children)) {
      const r: Node[] | null = ancestorChain(node.children, id, [
        ...trail,
        node,
      ]);
      if (r) return r;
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

// The node whose children list holds `id` — null when it sits at the page root.
function findParentNode(nodes: Node[], id: string): Node | null {
  for (const n of nodes) {
    if (!Array.isArray(n.children)) continue;
    if (n.children.some((c: Node) => c.id === id)) return n;
    const found: Node | null = findParentNode(n.children, id);
    if (found) return found;
  }
  return null;
}

// Loops and conditionals render their children straight through, so a `slot`
// under one is still read by whatever component sits above it.
const SLOT_TRANSPARENT = new Set(["map", "cond", "branch", "chunk-group"]);

// The component (or layout) whose slots a node's `slot` attribute names,
// looking past those pass-through wrappers. Null when the node lands in a
// plain element or at the page root — nothing there reads a slot name.
function slotHostOf(model: PageModel, id: string): Node | null {
  let node = findParentNode(model.nodes, id);
  while (node && SLOT_TRANSPARENT.has(node.kind)) {
    node = findParentNode(model.nodes, node.id);
  }
  return node && node.kind === "component" ? node : null;
}

// What we know about a placed component, which may be imported under a local
// name of its own (`import Layout from '../layouts/BaseLayout.astro'`) — so
// fall back to the file the import points at. Null means "no definition
// scanned", which is never the same answer as "has no slots".
function definitionOf(
  model: PageModel,
  node: Node,
  insertables: Insertable[],
): Insertable | null {
  const byName = insertables.find((c: Insertable) => c.name === node.name);
  if (byName) return byName;
  const imp = (model.imports || []).find((i) => i.name === node.name);
  const base = imp?.path
    .split("/")
    .pop()
    ?.replace(/\.astro$/i, "");
  return (base && insertables.find((c: Insertable) => c.name === base)) || null;
}

// ---------------------------------------------------------------------------
// Renaming a loop variable
//
// `services.map((service) => …)` — renaming `service` has to follow every
// reference below it, or the loop's own children stop compiling. Text-level
// rewriting, since the children hold code as strings.
// ---------------------------------------------------------------------------

const MAP_HEAD_RE =
  /^([\s\S]+?)\.map\(\s*\(\s*([\w$]+)\s*(?:,\s*([\w$]+)\s*)?\)\s*=>\s*\($/;

function splitMapHead(
  head: unknown,
): { data: string; item: string; index: string } | null {
  const m = String(head).trim().match(MAP_HEAD_RE);
  return m ? { data: m[1].trim(), item: m[2], index: m[3] || "" } : null;
}

// Whole identifier only: `service` but never the `service` in `x.service`
// (a property of something else) or in `services`.
const renameIdent = (code: unknown, from: string, to: string): string =>
  String(code ?? "").replace(
    new RegExp(`(?<![.\\w$])${from}(?![\\w$])`, "g"),
    to,
  );

// Text nodes are prose with {expressions} in it — rewrite only the braces,
// so a loop variable named `title` doesn't rewrite the word in a sentence.
const renameInBraces = (text: unknown, from: string, to: string): string =>
  String(text ?? "").replace(
    /\{([^{}]*)\}/g,
    (_: string, inner: string) => `{${renameIdent(inner, from, to)}}`,
  );

function renameLoopVar(nodes: Node[], from: string, to: string): void {
  for (const n of nodes) {
    if (n.kind === "map") {
      const p = splitMapHead(n.head);
      if (p) {
        // Only the data expression is a reference; the parameters are this
        // loop's own declarations.
        const data = renameIdent(p.data, from, to);
        if (data !== p.data) {
          n.head = `${data}.map((${p.item}${p.index ? `, ${p.index}` : ""}) => (`;
        }
        // Declarations in a statement-body loop read the outer item as
        // freely as the markup does.
        if (Array.isArray(n.body))
          n.body = n.body.map((line: string) => renameIdent(line, from, to));
        // A nested loop that re-declares the name shadows the outer one, so
        // everything below it means something else by it.
        if (p.item === from || p.index === from) continue;
      } else {
        n.head = renameIdent(n.head, from, to); // custom head — best effort
      }
    } else if (n.kind === "expr") {
      n.value = renameIdent(n.value, from, to);
    } else if (n.kind === "cond") {
      n.test = renameIdent(n.test, from, to);
    } else if (n.kind === "text") {
      n.value = renameInBraces(n.value, from, to);
    }
    for (const key of Object.keys(n.props || {})) {
      const v = n.props?.[key];
      if (v?.type === "expr") {
        if (!n.props) n.props = {};
        n.props[key] = { ...v, value: renameIdent(v.value, from, to) };
      }
    }
    if (Array.isArray(n.children)) renameLoopVar(n.children, from, to);
  }
}

// First element with this tag, depth-first. Used to land the selection on a
// layout's <body> when it is opened: the html/head wrapper above it is not
// what anyone came to edit, and <body> is the page's real root.
function findElementByTag(
  nodes: Node[] | null | undefined,
  tag: string,
): Node | null {
  for (const n of nodes || []) {
    if (n.kind === "element" && String(n.name).toLowerCase() === tag) return n;
    if (Array.isArray(n.children)) {
      const found: Node | null = findElementByTag(n.children, tag);
      if (found) return found;
    }
  }
  return null;
}

// What a freshly opened component starts on: its <body> when it owns the
// document (a layout), otherwise the first thing its markup renders. Leading
// comments and text aren't what the file is about, so they're skipped; if
// there's nothing else, the first node of any kind is better than nothing.
function openingSelection(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return findElementByTag(list, "body") || outermostNode(list);
}

// The outermost thing a page renders: its layout wrapper when it has one,
// otherwise the first real node. A doctype line, a leading comment or stray
// whitespace isn't what the page is about, so those are skipped — but any
// node beats selecting nothing.
function outermostNode(nodes: Node[] | null | undefined): Node | null {
  const list = Array.isArray(nodes) ? nodes : [];
  return (
    list.find((n: Node) => n.kind === "element" || n.kind === "component") ||
    list[0] ||
    null
  );
}

// A route is stored the way it identifies a page — slashless, so /de/hotel
// and /de/hotel/ are the same entry however a link was typed. A URL is a
// different thing: Astro's dev server serves exactly one of those spellings,
// and answers the other with a 404 help page. So the project's trailingSlash
// is applied on the way from one to the other, never before.
function routeToPath(
  route: string | null | undefined,
  trailingSlash: string,
): string {
  if (!route || route === "/") return route || "/";
  // An extension means a file, not a directory-style route: /rss.xml keeps
  // its shape under every setting, which is also how Astro checks it.
  if (trailingSlash === "always")
    return /\.[^/]+$/.test(route) ? route : route + "/";
  if (trailingSlash === "never") return route.replace(/\/$/, "");
  return route; // 'ignore' — the default, and it serves either
}

// Chooses an import path matching the page's existing style: if it already
// imports via a src alias (e.g. "@/components/X.astro"), reuse that alias
// root for the new import; otherwise fall back to a relative path.
function chooseImportPath(
  model: PageModel,
  { relative, srcRelative }: { relative?: string; srcRelative?: string },
): string | undefined {
  if (srcRelative) {
    for (const imp of model.imports) {
      if (imp.path.startsWith(".")) continue;
      for (const marker of ["/components/", "/layouts/"]) {
        const idx = imp.path.indexOf(marker);
        if (idx > 0) return imp.path.slice(0, idx + 1) + srcRelative;
      }
    }
  }
  return relative;
}

// `data.map((item[, index]) => (` → its pieces, or null when the head is
// hand-written code the loop editor can't model.
function parseLoopHead(
  head: unknown,
): { data: string; item: string; index: string } | null {
  const m = String(head || "").match(
    /^([\s\S]*?)\.map\(\s*\(\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\)\s*=>\s*\($/,
  );
  return m ? { data: m[1].trim(), item: m[2], index: m[3] || "" } : null;
}

// The loop variables in scope at a node: every enclosing map's item/index.
function loopVarsAt(nodes: Node[], id: string): string[] {
  const vars: string[] = [];
  const walk = (list: Node[], scope: string[]): boolean => {
    for (const n of list) {
      if (n.id === id) {
        vars.push(...scope);
        return true;
      }
      if (Array.isArray(n.children)) {
        const next =
          n.kind === "map"
            ? [
                ...scope,
                ...[
                  parseLoopHead(n.head)?.item,
                  parseLoopHead(n.head)?.index,
                ].filter((x): x is string => Boolean(x)),
              ]
            : scope;
        if (walk(n.children, next)) return true;
      }
    }
    return false;
  };
  walk(nodes, []);
  return [...new Set(vars)];
}

// Whether the props panel would offer this node a Content field — the rich
// inline editor over its words. The same test PropsPanel makes: children that
// are all text and simple inline tags, or an element still empty and able to
// hold text. Kept in step with it by hand; the two disagreeing would mean a
// double-click that focuses a field which isn't there.
function holdsInlineText(node: Node | null | undefined): boolean {
  if (!node || node.kind !== "element") return false;
  if (VOID_TAGS.has(String(node.name).toLowerCase())) return false;
  const kids = node.children;
  return isInlineOnly(kids) || !Array.isArray(kids) || kids.length === 0;
}

export default function App() {
  const [project, setProject] = useState<ProjectRef | null>(null); // [page-model] {path, name}
  const [scan, setScan] = useState<ProjectScan>({ // [page-model]
    pages: [],
    layouts: [],
    components: [],
  });
  const [projectClasses, setProjectClasses] = useState<string[]>([]); // [page-model]
  const [currentPage, setCurrentPage] = useState<CurrentPage | null>(null); // [page-model] active file {path, name, route?, kind}
  // Drill-down trail: [page, component, nested component, …]. The last entry
  // is what's on screen; anything before it is what Back/Escape returns to.
  const [editStack, setEditStack] = useState<EditStackEntry[]>([]); // [workspace]
  // Classes the selected element actually carries on the page, reported by the
  // preview. An expression-valued class attribute (`class:list={[…]}`,
  // `class={x}`) has no readable text in the source, so this is what lets the
  // style panel show the classes this instance resolved to.
  const [selectedClasses, setSelectedClasses] = useState<string[]>([]); // [selection]
  // Which selection the classes above describe, and a counter that lets the
  // effect below re-check the moment a report lands rather than on a timer.
  const classesForRef = useRef<string | null>(null);
  const [classesTick, setClassesTick] = useState(0); // [selection]
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null); // [selection] navigator row hover
  // Paths the page reports as having actually rendered something. Null until
  // the page has said anything, which is not the same as "nothing rendered".
  const [renderedPaths, setRenderedPaths] = useState<RenderedPathsSet>(null); // [canvas]
  // Nodes the page says are there but taking no part: display:none, and
  // pointer-events:none. Marked in the navigator (see StructurePanel).
  const [nodeStates, setNodeStates] = useState<NodeStatesMap>(null); // [canvas]
  // path -> the classes that node rendered with, for labelling rows whose
  // class is an expression the source can't resolve.
  const [nodeClasses, setNodeClasses] = useState<NodeClassesMap>(null); // [canvas]
  const [devUrl, setDevUrl] = useState<string | null>(null); // [dev-server]
  const [trailingSlash, setTrailingSlash] = useState("ignore"); // [dev-server]
  const [devStatus, setDevStatus] = useState("off"); // [dev-server] off | starting | on
  const [devLog, setDevLog] = useState(""); // [dev-server]
  const [devDiag, setDevDiag] = useState<DevDiag | null>(null); // [dev-server] {kind, nodePath, nodeVersion, …}
  const [busy, setBusy] = useState<string | null>(null); // [workspace] string message
  const [toast, setToast] = useState<PageToast | null>(null); // [workspace] {msg, kind}
  const [refreshKey, setRefreshKey] = useState(0); // [canvas]
  // Concrete paths behind a dynamic route, and which one the canvas is showing.
  type DynamicEntry = {
    route?: string;
    label?: string;
    props?: unknown;
    [key: string]: unknown;
  };
  const [dynamicPaths, setDynamicPaths] = useState<DynamicEntry[]>([]); // [page-model]
  // Routes the dev server serves that aren't files here — pages an integration
  // injected. A project can consist entirely of these (a site whose pages ship
  // in a package), in which case they are the only pages there are to show.
  const [injectedRoutes, setInjectedRoutes] = useState<InjectedRoute[]>([]); // [page-model]
  // One sampled entry per collection the open file reads by name, for the
  // binding picker. Keyed by collection; a name present with a null value has
  // been asked for and has no answer, which stops it being asked again.
  const [collectionSamples, setCollectionSamples] = useState< // [page-model]
    Record<string, unknown>
  >({});
  // Every collection the project has, so data anywhere in the site is
  // reachable from the picker — not only what this page already reads.
  const [collections, setCollections] = useState<CollectionInfo[]>([]); // [page-model]
  const sampleAskedRef = useRef<Set<string>>(new Set());
  const [dynamicIndex, setDynamicIndex] = useState(0); // [page-model]
  const [dynamicError, setDynamicError] = useState<string | null>(null); // [page-model]
  const leftTab = usePanelStore(selectPanelView('manager'));
  const setManagerView = usePanelStore((s) => s.setView);
  const leftTabRef = useRef<string | null>(leftTab);
  leftTabRef.current = leftTab;
  const propSchemaRestoreRef = useRef<string | null>("navigator");
  const definitionGateRef = useRef<{ open: boolean; path: string | null }>({
    open: false,
    path: null,
  });
  const [cmsRel, setCmsRel] = useState<string | null>(null); // [cms] JSON file open in the CMS editor
  // Content collection open in the schema-driven editor. Only one of the two
  // is ever open: they edit the same kind of thing in two different ways.
  const [contentName, setContentName] = useState<string | null>(null); // [cms]
  // Which stylesheet group the variables sheet is showing: { file, index }.
  const [varsGroup, setVarsGroup] = useState<VarsGroup | null>(null); // [workspace]
  const [cmsTick, setCmsTick] = useState(0); // [cms] bumped on save, refreshes counts
  const [cmsSettings, setCmsSettings] = useState(false); // [cms] editing that collection's fields
  const [inPreview, setInPreview] = useState(false); // [workspace] interactive full-site preview
  const [previewSrc, setPreviewSrc] = useState<string | null>(null); // [workspace]
  // The path the canvas is on, kept where the preview toggle can read it: it's
  // derived at the bottom of this component (a dynamic page's entry is picked
  // there), long after the callbacks up here are defined.
  const livePathRef = useRef<string | null>(null);
  const liveUrlRef = useRef<string | null>(null);
  const [termOpen, setTermOpen] = useState(false); // [workspace] bottom terminal dock
  const [animOpen, setAnimOpen] = useState(false); // [workspace] PROTOTYPE: animations editor overlay
  const [codeOpen, setCodeOpen] = useState(false); // [workspace] bottom code dock (mutually exclusive with terminal)
  // Session-only workspace fill (#110). Dropped whenever the dock hides.
  const [codeFullscreen, setCodeFullscreen] = useState(false); // [workspace]
  // Increments on canvas mutations while the code dock is open, so the dock
  // can warn before staged edits would overwrite canvas changes.
  const [canvasSeq, setCanvasSeq] = useState(0); // [canvas]
  const codeOpenRef = useRef(codeOpen);
  codeOpenRef.current = codeOpen;
  const [dockHeight, setDockHeight] = useState(() => // [workspace]
    readDockHeight(dockHeightStore),
  );
  const setSharedDockHeight = useCallback((next: number) => { // [workspace]
    setDockHeight(next);
    writeDockHeight(dockHeightStore, next, window.innerHeight);
  }, []);
  const [codeWin, setCodeWin] = useState<CodeWin | null>(null); // [workspace] file-only: { kind:'file', rel, title, language, … }
  const [codeWinBuffer, setCodeWinBuffer] = useState<string | null>(null); // [workspace]
  const openCodeDockRef = useRef<(() => boolean) | null>(null); // latest dock-routing open, for Enter
  const selectionKeysRef = useRef<string[]>([]); // node keys ⇧⌘C resolves to file:line
  // After CSS dock saves, ask the canvas to re-fetch ?astro&type=style modules
  // (morph's page-changed path otherwise keeps the previous stylesheet).
  const [fileText, setFileText] = useState(""); // [workspace] loaded text for kind:'file'
  // Breakpoint lives here, not in PreviewPane: a re-mount of that pane must
  // not silently drop the user out of the view they picked (which would
  // reload every preview iframe and flash the canvas white).
  const [device, setDevice] = useState("desktop"); // [canvas]
  // The project's breakpoint list (#210) — read once per project open from
  // atomcrafter.breakpoints.json, and the single source both the canvas buttons
  // and the style panel's breakpoint list render from, so a breakpoint
  // resolves to the same width in both.
  const [breakpoints, setBreakpoints] = // [canvas]
    useState<Breakpoint[]>(DEFAULT_BREAKPOINTS);
  useEffect(() => { // [canvas]
    if (!project?.path) return undefined;
    let live = true;
    ipc.breakpoints.read().then((r) => {
      if (!live || !r.ok || !Array.isArray(r.value) || !r.value.length) return;
      setBreakpoints(r.value);
      // loadProject's reset to 'desktop' is a sane guess before this
      // resolves, but the actual base breakpoint might not be named that —
      // any entry can be base — so correct it once the real list is in.
      const base = r.value.find((bp) => bp.base) ?? r.value[0];
      setDevice(base.id);
    });
    return () => {
      live = false;
    };
  }, [project?.path]);
  // The breakpoint manager popover (#211) edits the list in place; persisting
  // here (rather than inside the popover) keeps atomcrafter.breakpoints.json in
  // sync with the one piece of state the canvas buttons and style panel both
  // already render from.
  const updateBreakpoints = useCallback((next: Breakpoint[]) => { // [canvas]
    setBreakpoints(next);
    ipc.breakpoints.write({ breakpoints: next });
  }, []);
  // Bumped every time the page itself makes the selection, so the navigator
  // scrolls the row into view — a counter, not the id, so clicking the same
  // element twice still reveals it.
  const [revealTick, setRevealTick] = useState(0); // [selection]
  // ⌘Enter asks the props panel to open Settings and take the caret into the
  // class field — a counter, so pressing it again re-focuses.
  // Git state, read here so the History panel and the title-bar chip cannot
  // disagree about which branch is checked out. The chip still refreshes it on
  // its own schedule; this is the copy the panel reads.
  const [gitInfo, setGitInfo] = useState<GitInfo | null>(null); // [git]
  // The commit being previewed, or null for the working tree. See phase 4:
  // while this is set the canvas points at a separate server and the editor is
  // read-only.
  const [previewRef, setPreviewRef] = useState<string | null>(null); // [git]
  const [previewInfo, setPreviewInfo] = useState<PreviewInfo | null>(null); // [git] {url, subject, when}
  const [classFocus, setClassFocus] = useState(0); // [selection]
  const [contentFocus, setContentFocus] = useState(0); // [selection]
  // The asset request a field is waiting on, and the tab to go back to once
  // it's answered — "Choose Image…" borrows the left panel rather than
  // opening a window over the canvas.
  const [assetPick, setAssetPick] = useState<AssetPickRequest | null>(null); // [workspace]
  const tabBeforePick = useRef<string | null>(null);
  // Bumped by ⌘⇧A: the Components panel opens its naming dialog when it changes.
  const [createRequest, setCreateRequest] = useState(0); // [workspace]
  // Bumped by ⌘⇧G: GitChip commits when this increments (if dirty).
  const [commitRequest, setCommitRequest] = useState(0); // [git]
  const [mergeConflict, setMergeConflict] = useState<WireConflictResult | null>( // [git]
    null,
  );
  // Branch switch refused because uncommitted work cannot come along —
  // { from, branch, files }. Same question the chip asks; History opens it too.
  const [branchSwitch, setBranchSwitch] = useState<BranchSwitch | null>(null); // [git]
  const [branchSwitchBusy, setBranchSwitchBusy] = useState<string | null>(null); // [git]

  // A layout is just a component that lives in src/layouts — it can be
  // placed on a page like any other. Every lookup that answers "what do we
  // know about the component named X" has to search both lists, or a placed
  // layout would come back with no props, no slots and no rest support.
  // Components win a name collision: they're the more likely intent.
  const insertables = useMemo( // [page-model]
    () => [...scan.components, ...scan.layouts],
    [scan.components, scan.layouts],
  );

  const devLogRef = useRef("");
  const pageStateRef = useRef<PageStateMirror>({
    currentPage: null,
    pageState: null,
  });
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedIdRef = useRef<string | null>(null);

  // A report from the canvas about what the selected element's classes really
  // are. It is always about whatever is selected right now — the canvas is
  // asked for the tracked path — so this records which element it answered
  // for, which is what lets the panel tell a fresh answer from a stale one.
  const receiveClasses = useCallback((list: string[]) => { // [selection]
    classesForRef.current = selectedIdRef.current;
    setSelectedClasses(list);
    setClassesTick((n) => n + 1);
  }, []);
  const editStackRef = useRef<EditStackEntry[]>([]);
  editStackRef.current = editStack;
  const inPreviewRef = useRef(false);
  inPreviewRef.current = inPreview;
  const previewPathRef = useRef<string | null>(null);
  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  // ----------------------------------------------------------------
  // Toasts & events
  // ----------------------------------------------------------------

  // Why the dev server isn't running (missing Node, a Node too old for the
  // project's Astro, uninstalled deps). Only asked for once it has failed —
  // the answer is what the offline pane explains instead of a raw log.
  // projectRef is declared further down, but this only reads it when called.
  const diagnose = useCallback(() => { // [dev-server]
    const p = projectRef.current?.path;
    if (!p) return;
    ipc.dev.diagnose(p).then((r) => {
      if (!r.ok || !isRecord(r.value)) {
        setDevDiag(null);
        return;
      }
      setDevDiag(r.value);
    });
  }, []);

  // `picked` is passed as literal true by the pick itself — the Cancel button
  // hands this its click event, which must not read as a pick.
  const endAssetPick = useCallback((picked?: boolean | Event) => { // [workspace]
    clearAssetRequest();
    setAssetPick(null);
    if (usePanelStore.getState().manager.view === "assets") {
      setManagerView("manager", picked === true ? "navigator" : tabBeforePick.current || "navigator");
    }
    tabBeforePick.current = null;
    // The navigator opens on the element that was just given an asset, not
    // wherever it happened to be scrolled.
    if (picked === true) setRevealTick((n) => n + 1);
  }, []);

  useEffect(() => { // [workspace]
    return onAssetRequest((req) => {
      if (!req) return; // cleared from this side already
      setAssetPick({
        ...req,
        // The entry rides along: which root it came from decides whether the
        // field writes a URL, an import, or a path relative to its own file.
        onPick: (rel, entry) => {
          req.onPick(rel, entry);
          endAssetPick(true);
        },
      });
      const currentView = usePanelStore.getState().manager.view;
      if (currentView !== "assets") tabBeforePick.current = currentView;
      setManagerView("manager", "assets");
    });
  }, [endAssetPick]);

  const showToast = useCallback<ShowToastFn>((msg, kind = "info") => { // [workspace]
    const toastKind: PageToast["kind"] =
      kind === "error" || kind === "success" || kind === "info" ? kind : "info";
    setToast({ msg, kind: toastKind });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const persistPage = useCallback( // [page-model]
    async (pagePath: string, model: PageModel) => {
      const r = await ipc.page.write({ pagePath, model });
      if (!r.ok) throw new Error(r.error.message);
    },
    [],
  );
  const persistSource = useCallback( // [page-model]
    async (pagePath: string, source: string) => {
      const r = await ipc.page.writeRaw({ pagePath, source });
      if (!r.ok) throw new Error(r.error.message);
    },
    [],
  );

  const {
    pageState,
    setPageState,
    selectedId,
    setSelectedId,
    setProp,
    setProps,
    moveNode,
    removeNode,
    duplicateNode,
    setNodeText,
    renameProp,
    changeNodeKind: applyChangeNodeKind,
    changeElementTag,
    setComment,
    toggleElseBranch,
    setFrontmatter,
    setExtraFrontmatter,
    setNodeContent,
    setNodeInline,
    changeLayout: applyChangeLayout,
    undo,
    redo,
    historyTick,
    bumpHistoryTick,
    pushCommand,
    flushSave,
    dropPageHistory,
    applyMutation,
    setSource: setRawSource,
  } = usePageModel({ insertables, showToast, persistPage, persistSource });

  // Engine-backed breakpoint actions (#214): base flip / pause / delete rewrite
  // every compiled style-model file as one grouped undo command. Plain list
  // edits (add/rename/reorder/icon) still go through updateBreakpoints alone.
  const handleBreakpointSetBase = useCallback( // [canvas]
    async (id: string) => {
      const next = setBaseBreakpoint(breakpoints, id);
      if (next === breakpoints) return;
      const label = next.find((bp) => bp.id === id)?.label ?? id;
      try {
        const result = await runSetBase(breakpoints, next, label);
        setBreakpoints(result.breakpoints);
        if (result.command) pushCommand(result.command);
        if (result.toast) showToast(result.toast.msg, result.toast.kind);
      } catch (err) {
        showToast(cleanError(err), "error");
      }
    },
    [breakpoints, pushCommand, showToast],
  );

  const handleBreakpointPause = useCallback( // [canvas]
    async (id: string, paused: boolean) => {
      const next = pauseBreakpoint(breakpoints, id, paused);
      if (next === breakpoints) return;
      try {
        const result = await runPauseToggle(breakpoints, next);
        setBreakpoints(result.breakpoints);
        if (result.command) pushCommand(result.command);
      } catch (err) {
        showToast(cleanError(err), "error");
      }
    },
    [breakpoints, pushCommand, showToast],
  );

  const handleBreakpointDelete = useCallback( // [canvas]
    async (id: string) => {
      const target = breakpoints.find((bp) => bp.id === id);
      if (!target || target.base) return;
      const next = deleteBreakpoint(breakpoints, id);
      if (next === breakpoints) return;
      try {
        const impact = await measureDeleteImpact(id);
        const scope =
          impact.files === 0
            ? "No compiled styles reference this breakpoint."
            : `Affects ${impact.rules} rule${impact.rules === 1 ? "" : "s"} across ${impact.files} file${impact.files === 1 ? "" : "s"}.`;
        if (
          !(await confirmDialog({
            title: `Delete ${target.label}?`,
            body: `${scope} This cannot be merged into another breakpoint — one Undo restores every touched file.`,
            confirmLabel: "Delete",
            danger: true,
          }))
        ) {
          return;
        }
        const result = await runDeleteBreakpoint(breakpoints, next, id);
        setBreakpoints(result.breakpoints);
        if (result.command) pushCommand(result.command);
        if (device === id) {
          const base =
            result.breakpoints.find((bp) => bp.base) ?? result.breakpoints[0];
          if (base) setDevice(base.id);
        }
      } catch (err) {
        showToast(cleanError(err), "error");
      }
    },
    [breakpoints, device, pushCommand, showToast],
  );

  pageStateRef.current = { currentPage, pageState };
  selectedIdRef.current = selectedId;

  useEffect(() => { // [dev-server]
    const offProgress = ipc.dev.onProgress((data: unknown) => {
      const message = isRecord(data) ? data.message : undefined;
      setBusy(typeof message === "string" ? message : null);
    });
    const offExit = ipc.dev.onExit((data: unknown) => {
      const log =
        isRecord(data) && typeof data.log === "string" ? data.log : null;
      setDevStatus("off");
      setDevUrl(null);
      if (log) {
        devLogRef.current = log;
        setDevLog(log);
      }
      diagnose();
    });
    const offLog = ipc.dev.onLog((chunk) => {
      devLogRef.current = stripAnsi(devLogRef.current + chunk).slice(-4000);
      setDevLog(devLogRef.current);
    });
    return () => {
      offProgress();
      offExit();
      offLog();
    };
  }, []);

  // ----------------------------------------------------------------
  // Recovering the preview after a compile error
  // ----------------------------------------------------------------
  //
  // See src/previewRecovery.js for what this is for and why it asks the server
  // rather than reading the error screen or the log.
  //
  // The route is read through `livePathRef` rather than named as a dependency:
  // it is assigned far below this hook, so a dep array mentioning it reads it
  // before its declaration and the whole app throws (see test/app-renders.js,
  // which is here because that has happened before). The ref is current by the
  // time a probe actually runs, and the watch has no reason to be rebuilt just
  // because the route changed.
  useEffect(() => { // [dev-server]
    if (!devUrl) return undefined;
    // Both of these arrive with the main process, which does not reload when the
    // renderer does (see VITE_DEV_SERVER_URL): a renderer newer than the bridge
    // would call undefined and take the app down with it. Absent means there is
    // nothing to ask, which is the same answer as having no dev server.
    if (!ipc.dev.canProbe()) {
      return undefined;
    }
    const watch = createPreviewWatch({
      probe: async (): Promise<PreviewProbeResult> => {
        const r = await ipc.dev.probePage(
          devUrl + (livePathRef.current || "/"),
        );
        if (r.ok && isRecord(r.value) && typeof r.value.ok === "boolean") {
          return { ok: r.value.ok };
        }
        return { ok: false };
      },
      onRecover: () => setRefreshKey((k) => k + 1),
    });
    // Every write the app makes, plus every change made outside it.
    const offWrite = ipc.page.onMaybeChanged((d: unknown) => {
      watch.poke();
      // A change from outside the app — an editor, a script, a checkout. The
      // canvas normally hears about it over the dev server's HMR socket, and
      // when that socket has gone quiet (a dev server restarted under a canvas
      // that stayed open, a machine that slept) nothing says so: the page just
      // stops updating and the only way to see an edit is the refresh button.
      // The app's own watcher saw this change, so it says it directly too.
      if (isRecord(d) && d.external) tellCanvas({ type: "avb:patch-now" });
      // `<style>` text changed in a persisted .astro file (dock or styles
      // panel). Morph does not re-fetch already-loaded style modules, so
      // ask the canvas to patch them from a fresh no-store fetch.
      if (isRecord(d) && d.styles) tellCanvas({ type: "avb:reload-styles" });
    });
    return () => {
      offWrite();
      watch.stop();
    };
  }, [devUrl]);

  // ----------------------------------------------------------------
  // Project lifecycle
  // ----------------------------------------------------------------

  const rescan = useCallback( // [page-model]
    async (projectPath: string): Promise<ProjectScan | null> => {
      const r = await ipc.project.scan(projectPath);
      const result = r.ok && isProjectScan(r.value) ? r.value : null;
      if (result) setScan(result);
      if (result?.trailingSlash) setTrailingSlash(String(result.trailingSlash));
      ipc.project
        .listClasses(projectPath)
        .then((rc) => {
          const classes =
            rc.ok && Array.isArray(rc.value)
              ? rc.value.filter((c): c is string => typeof c === "string")
              : [];
          setProjectClasses(classes);
        })
        .catch(() => {});
      return result;
    },
    [],
  );

  const startPreview = useCallback( // [dev-server]
    async (projectPath: string) => {
      setDevStatus("starting");
      const result = await ipc.dev.startServer(projectPath);
      if (!result.ok) {
        setDevStatus("off");
        setBusy(null);
        showToast(
          `Preview failed to start — see the log in the preview area.`,
          "error",
        );
        const msg = cleanError(new Error(result.error.message));
        devLogRef.current = msg;
        setDevLog(msg);
        diagnose();
        return;
      }
      const value = isRecord(result.value) ? result.value : {};
      const url = typeof value.url === "string" ? value.url : "";
      const external = Boolean(value.external);
      const resolved =
        typeof value.trailingSlash === "string"
          ? value.trailingSlash
          : undefined;
      setDevUrl(url);
      if (resolved) setTrailingSlash(resolved);
      setDevStatus("on");
      setDevDiag(null);
      if (external) {
        showToast(
          `Reusing the dev server already running for this project (${url}) — canvas outlines need the app's own server, so stop that one to enable them.`,
          "info",
        );
      }
      // Keep the start screen's picture of this project current in the
      // background, using the server that just came up rather than asking
      // for a second one — a few seconds in, so it doesn't compete with the
      // canvas's own first load for the same server.
      setTimeout(() => {
        ipc.recents.refreshThumb({ projectPath, url, background: true });
      }, 6000);
    },
    [showToast, diagnose],
  );

  const loadProject = useCallback( // [page-model]
    async (projectPath: string) => {
      const name =
        projectPath.split(/[\\/]/).filter(Boolean).pop() || projectPath;
      setProject({ path: projectPath, name });
      setManagerView("manager", "navigator");
      // Every project opens on its base breakpoint — a breakpoint left over
      // from the last project isn't a choice the user made about this one.
      // 'desktop' is a placeholder until the breakpoints-read effect below
      // corrects it to whichever entry this project actually flags base.
      setDevice("desktop");
      ipc.recents.add(projectPath);
      const result = await rescan(projectPath);
      if (!result) {
        setBusy(null);
        showToast("Couldn't scan that project.", "error");
        return;
      }

      const hasDepsResult = await ipc.project.hasNodeModules(projectPath);
      const hasDeps = hasDepsResult.ok ? hasDepsResult.value : false;
      if (!hasDeps) {
        const installResult = await ipc.project.installDeps(projectPath);
        if (!installResult.ok) {
          showToast(installResult.error.message, "error");
        }
        setBusy(null);
      }
      startPreview(projectPath);
      ipc.project.watch(projectPath);

      const first =
        result.pages.find((p) => p.name === "index.astro") ||
        result.pages[0] ||
        null;
      if (first) selectPage(first);
    },
    [rescan, startPreview],
  );

  // A window can come up owing a project: one was picked from the menu and the
  // window reloaded to let go of the last one, or (in dev) the code was reloaded
  // under a project that was open. Null on a cold start and after a window
  // somebody closed, both of which belong on the welcome screen.
  const reopenedRef = useRef(false);
  useEffect(() => { // [page-model]
    if (reopenedRef.current) return;
    reopenedRef.current = true;
    ipc.project
      .pending()
      .then((r) => {
        if (r.ok && typeof r.value === "string") loadProject(r.value);
      })
      .catch(() => {});
  }, [loadProject]);

  // ----------------------------------------------------------------
  // Page loading & saving
  // ----------------------------------------------------------------

  // Leaving a project. Main lets go of everything the project had running and
  // starts the window over — forty pieces of state, an undo stack, a canvas
  // holding a page, a watcher and a dev server all belong to the project that
  // was open, and a fresh renderer is the only way to be certain none of it is
  // still here when the next one opens. `next` is the project to open after,
  // which main holds for the window that comes back: a choice made before a
  // reload has to survive it. Anything unsaved goes to disk first.
  const leaveProject = useCallback( // [page-model]
    async (next: string | null = null) => {
      await flushSave();
      await ipc.project.close(next);
    },
    [flushSave],
  );

  useEffect(() => { // [page-model]
    const offClose = ipc.menu.on("closeProject", () => {
      if (projectRef.current) void leaveProject(null);
    });
    const offOpen = ipc.menu.on("openProject", async () => {
      const openResult = await ipc.project.openDialog();
      const picked =
        openResult.ok && isRecord(openResult.value) ? openResult.value : null;
      const nextRaw = picked?.projectPath || picked?.path || null;
      const next = typeof nextRaw === "string" ? nextRaw : null;
      if (!next) return;
      // Nothing open yet: this IS the welcome screen's own button.
      if (!projectRef.current) {
        loadProject(next);
        return;
      }
      void leaveProject(next);
    });
    return () => {
      offClose?.();
      offOpen?.();
    };
  }, [leaveProject, loadProject]);

  // Opens any .astro file for editing — a page, or a component drilled into.
  // `currentPage` is simply whatever is being edited, so saving, undo, the
  // navigator, and the props panel all follow without special cases.
  const openFile = useCallback( // [page-model]
    async (entry: CurrentPage) => {
      await flushSave();
      setCurrentPage(entry);
      setSelectedId(null);
      if (!entry.path) return;
      const rp = await ipc.page.read(entry.path);
      const result = rp.ok && isPageReadResult(rp.value) ? rp.value : null;
      if (!result) {
        setPageState(null);
        return;
      }
      setPageState({ ...result, dirty: false, path: entry.path });
      // Whatever opens, opens on something rather than nothing: a component on
      // its <body> when it has one, else the first element it renders; a page
      // on its outermost node, which is the layout wrapper when it has one.
      if (result?.model?.nodes) {
        const start =
          entry.kind === "component"
            ? openingSelection(result.model.nodes)
            : outermostNode(result.model.nodes);
        if (start) setSelectedId(start.id);
      }
      dropPageHistory(); // page snapshots don't apply to another page; commands stay
    },
    [flushSave],
  );

  // What's typed in the URL bar while it's being edited; null means "show the
  // real one". Kept separate so the bar keeps tracking the canvas until you
  // actually start typing.
  const [urlDraft, setUrlDraft] = useState<string | null>(null); // [workspace]

  const selectPage = useCallback( // [page-model]
    async (page: ScanPage) => {
      // Opening a page from the switcher leaves any component drill-down.
      setEditStack([{ ...page, kind: "page" }]);
      await openFile({ ...page, kind: "page" });
    },
    [openFile],
  );

  // An injected route has no file in this project to open — its source lives
  // in a dependency — so this points the canvas at it and leaves the editor
  // empty rather than pretending there is a model behind it.
  const selectRoute = useCallback( // [page-model]
    async (entry: InjectedRoute) => {
      await flushSave();
      setEditStack([]);
      setCurrentPage({
        kind: "route",
        name: entry.route,
        route: entry.route,
        from: entry.from ?? undefined,
      });
      setPageState(null);
      setSelectedId(null);
    },
    [flushSave],
  );

  // Enter in the URL bar. A route names a page file, so this switches the
  // editor to it rather than pointing the canvas somewhere the panels know
  // nothing about — the model and the canvas showing different pages is the
  // one state the app can't represent.
  const goToUrl = useCallback( // [page-model]
    (typed: string) => {
      setUrlDraft(null);
      const raw = String(typed || "").trim();
      if (!raw) return;
      // Accept a full URL or a bare path.
      let route = raw;
      const m = raw.match(/^https?:\/\/[^/]+(\/.*)?$/i);
      if (m) route = m[1] || "/";
      if (!route.startsWith("/")) route = "/" + route;
      route = route.replace(/\?.*$|#.*$/, "");
      const norm = (r: string) => (r !== "/" ? r.replace(/\/$/, "") : r);
      const page = (scan.pages || []).find(
        (p) => norm(p.route) === norm(route),
      );
      if (page) {
        selectPage(page);
        return;
      }
      showToast(`No page matches ${route}`, "error");
    },
    [scan.pages, showToast, selectPage],
  );

  // Re-reads whatever is open straight from disk. A git checkout rewrites the
  // working tree wholesale, and the file watcher can't be relied on for it:
  // events for files the app itself wrote moments earlier are suppressed (so
  // its own save isn't echoed back), which is exactly the case when you edit,
  // switch branch, and expect to see the other branch's content.
  const reloadFromDisk = useCallback(async () => { // [page-model]
    const proj = projectRef.current;
    const open = pageStateRef.current.currentPage;
    if (!proj) return;
    const result = await rescan(proj.path);
    if (!open || !open.path || !result) return;
    // The open file may not exist on the branch just switched to.
    const stillThere =
      result.pages.some((p) => p.path === open.path) ||
      result.components.some((c) => c.path === open.path) ||
      result.layouts.some((l) => l.path === open.path);
    if (stillThere) {
      const rf = await ipc.page.read(open.path);
      const fresh = rf.ok && isPageReadResult(rf.value) ? rf.value : null;
      if (!fresh) return;
      setPageState({ ...fresh, dirty: false, path: open.path });
      setSelectedId(null);
      dropPageHistory(); // page snapshots don't apply to another page; commands stay
    } else {
      const next = result.pages[0] || null;
      setEditStack(next ? [{ ...next, kind: "page" }] : []);
      if (next) await openFile({ ...next, kind: "page" });
      else {
        setCurrentPage(null);
        setPageState(null);
        setSelectedId(null);
      }
    }
    setRefreshKey((k) => k + 1); // the preview is showing the old branch too
  }, [rescan, openFile]);

  // Drill into a component: its own file becomes the edited document, and the
  // stack remembers what to come back to (pages and components alike, so
  // nesting works to any depth).
  const openComponent = useCallback( // [workspace]
    async (
      name: string,
      hostPath: string | null | undefined,
      hostOcc = 0,
      filePath: string | null = null,
    ) => {
      // A tag is only a local binding — `import Layout from
      // '@/layouts/BaseLayout.astro'` renders as <Layout> — so follow the
      // page's own import first, and fall back to matching by filename.
      const { currentPage: host, pageState: state } = pageStateRef.current;
      const spec = (state?.model?.imports || []).find(
        (i) => i.name === name,
      )?.path;
      let comp = null;
      // A caller that already knows the file means THAT file — the instances
      // popup names a component by where it lives, and two folders can hold
      // the same basename.
      if (filePath) {
        comp = scan.components.find((c) => c.path === filePath) ||
          scan.layouts.find((l) => l.path === filePath) || {
            name,
            path: filePath,
          };
      }
      if (!comp && spec && host?.path) {
        const proj = projectRef.current;
        if (!proj) return;
        const resolveResult = await ipc.project.resolveImport({
          projectPath: proj.path,
          fromFile: host.path,
          spec,
        });
        const file =
          resolveResult.ok &&
          isRecord(resolveResult.value) &&
          typeof resolveResult.value.path === "string"
            ? resolveResult.value.path
            : null;
        if (file && /\.astro$/i.test(file)) {
          comp = {
            name: (file.split("/").pop() || name).replace(/\.astro$/i, ""),
            path: file,
          };
        } else if (file) {
          // A framework island (.jsx/.svelte/…) has no Astro tree to show.
          showToast(
            `<${name}> is a ${file.split(".").pop()} component — edit it in code.`,
            "error",
          );
          return;
        }
      }
      comp =
        comp ||
        scan.components.find((c) => c.name === name) ||
        scan.layouts.find((l) => l.name === name);
      if (!comp) {
        showToast(`Can't find a file for <${name}>.`, "error");
        return;
      }
      const stack = editStackRef.current;
      // The canvas keeps showing the page, so remember which instance was
      // opened — that region stays lit while the rest dims. Drilling deeper
      // keeps the outermost instance as the focus: a nested component's
      // internals aren't addressable in the page's own markers.
      //
      // Which copy of it, too: a component rendered inside a loop is on the
      // page once per item, and opening one card means that card. Without the
      // occurrence every instance stayed lit, and editing one looked like
      // editing all of them.
      //
      // A layout is the exception: it wraps <html>, so the instance IS the
      // page and there is nothing around it to dim. Its path still names the
      // focus — clicks route by it, and one in the page's own content still
      // means "I'm done in here" — but the lit region would be the page's slot
      // content, which is the one part of the canvas the layout does NOT own.
      // Dimming the header, the sidebar and the footer while lighting the page
      // body said the opposite of what opening a layout does.
      const top = stack[stack.length - 1];
      const hostNode = hostPath
        ? nodeAtPath(
            state?.model?.nodes || [],
            (String(hostPath).split("|").pop() || "0").split(".").map(Number),
          )
        : null;
      const focusPath = top?.focusPath ?? hostPath ?? null;
      const nested = top?.focusPath != null;
      const focusOcc = nested ? (top.focusOcc ?? 0) : hostOcc;
      const focusWhole = nested ? !!top.focusWhole : hostNode?.id === "layout";
      const entry = {
        kind: "component",
        name: comp.name,
        path: comp.path,
        focusPath,
        focusOcc,
        focusWhole,
        hostKey: hostPath ?? null,
      };
      setEditStack((s) =>
        s.some((e) => e.path === comp.path) ? s : [...s, entry],
      );
      await openFile(entry);
    },
    [scan.components, scan.layouts, openFile, showToast],
  );

  // Back out one level: to the parent component if nested, else to the page.
  const closeComponent = useCallback(async () => { // [workspace]
    const stack = editStackRef.current;
    if (stack.length < 2) return;
    const next = stack.slice(0, -1);
    setEditStack(next);
    await openFile(next[next.length - 1]);
  }, [openFile]);

  // Prop Schema rail gate (#393): unlock + auto-open on definition drill-in;
  // restore the prior left tab when leaving back to a page.
  const definitionOpen =
    currentPage?.kind === "component" && !!currentPage.path;
  const managerGroups = useMemo(() => railGroups(definitionOpen), [definitionOpen]); // [workspace]
  const definitionPath =
    definitionOpen && currentPage?.path ? currentPage.path : null;
  useEffect(() => { // [workspace]
    const prev = definitionGateRef.current;
    const open = definitionOpen;
    const path = definitionPath;
    definitionGateRef.current = { open, path };
    if (open && !prev.open) {
      const { leftTab: next, restoreTab } = onPropSchemaGateEnter(
        leftTabRef.current,
      );
      propSchemaRestoreRef.current = restoreTab;
      setManagerView("manager", next);
    } else if (open && prev.open && path && path !== prev.path) {
      setManagerView("manager", PROP_SCHEMA_TAB);
    } else if (!open && prev.open) {
      setManagerView("manager", onPropSchemaGateLeave(propSchemaRestoreRef.current));
    }
  }, [definitionOpen, definitionPath]);

  // ----------------------------------------------------------------
  // Undo / redo
  //
  // One stack for the whole app, so ⌘Z means "undo the last thing I did"
  // wherever focus happens to be. Two kinds of entry live in it:
  //
  //   snapshot — the page model (or raw source) before an edit. Cheap to take
  //              and restores structure exactly, but only meaningful for the
  //              page it came from, so these are dropped when a page closes.
  //   command  — an {undo, redo} pair for anything outside the page model:
  //              a CSS file, a CMS entry, an asset rename. Each records how to
  //              put things back, so these survive page switches.
  // ----------------------------------------------------------------

  // Previewing an old version points the canvas at a second dev server running
  // against a checkout of that commit, and makes the editor read-only. The
  // read-only part is not decoration: the files behind that server are a
  // disposable checkout, so anything typed into them would be thrown away the
  // moment the preview ends, with nothing to say it had happened.
  const previewCommit = useCallback( // [git]
    async (commit: {
      hash: string;
      subject?: string;
      when?: string | number;
    }) => {
      if (!project) return;
      setBusy("Getting that version ready…");
      try {
        const r = await ipc.preview.atCommit({
          projectPath: project.path,
          ref: commit.hash,
        });
        if (!r.ok) throw new Error(r.error.message);
        setPreviewRef(commit.hash);
        const previewVal = isRecord(r.value) ? r.value : {};
        setPreviewInfo({
          url: typeof previewVal.url === "string" ? previewVal.url : "",
          subject: commit.subject,
          when: commit.when,
        });
      } catch (err) {
        showToast(cleanError(err), "error");
      } finally {
        setBusy(null);
      }
    },
    [project, showToast],
  );

  // Named apart from exitPreview below, which is the app's own interactive
  // preview mode — a different thing entirely.
  const exitCommitPreview = useCallback(async () => { // [git]
    setPreviewRef(null);
    setPreviewInfo(null);
    if (project) await ipc.preview.stop({ projectPath: project.path });
  }, [project]);

  // Leaving the project (or closing it) must not leave a second server and a
  // checkout behind inside it.
  useEffect(() => { // [git]
    if (!project) return undefined;
    return () => {
      ipc.preview.stop({ projectPath: project.path });
    };
  }, [project?.path]);

  const refreshGit = useCallback(async () => { // [git]
    if (!project) return null;
    const r = await ipc.git.info(project.path);
    const info = r.ok ? r.value : null;
    setGitInfo(info);
    return info;
  }, [project]);

  useEffect(() => { // [git]
    refreshGit();
  }, [refreshGit, refreshKey]);

  // ----------------------------------------------------------------
  // External file changes → refresh panels
  // ----------------------------------------------------------------

  useEffect(() => { // [page-model]
    const off = ipc.fs.onChanged(async (data: unknown) => {
      const filesUnknown = isRecord(data) ? data.files : undefined;
      const files = Array.isArray(filesUnknown)
        ? filesUnknown.filter((f): f is string => typeof f === "string")
        : [];
      const proj = projectRef.current;
      if (!proj) return;

      // Refresh pages list, palette, and prop schemas.
      const scanResult = await rescan(proj.path);
      if (!scanResult) return;

      const { currentPage: page, pageState: state } = pageStateRef.current;
      if (!page) return;
      // Chunk .html files feed the open page's Fragment subtrees — treat a
      // change to any of them like a change to the page itself.
      const affectsPage =
        files.includes(page.path || "") ||
        files.some((f: string) => f.toLowerCase().endsWith(".html"));
      if (!affectsPage) return;

      // Current page deleted externally.
      if (!scanResult.pages.some((p) => p.path === page.path)) {
        setCurrentPage(null);
        setPageState(null);
        setSelectedId(null);
        return;
      }

      // Hot-reload the current page's model unless the user has unsaved
      // edits in flight (their pending save would win anyway).
      if (state?.dirty) return;
      if (!page.path) return;

      const rr = await ipc.page.read(page.path);
      if (!rr.ok || !isPageReadResult(rr.value)) return;
      const result = rr.value;
      if (!result.editable || !result.model || !state?.model) {
        setPageState({ ...result, dirty: false, path: page.path });
        setSelectedId(null);
        return;
      }

      // Re-select the node at the same tree position (ids regenerate).
      const selId = selectedIdRef.current;
      let nextSelected = selId;
      if (selId && selId !== "layout" && selId !== "frontmatter") {
        const trail = pathOfNode(state.model.nodes, selId);
        nextSelected = trail
          ? (nodeAtPath(result.model.nodes, trail)?.id ?? null)
          : null;
      }
      setPageState({ ...result, dirty: false, path: page.path });
      setSelectedId(nextSelected);
    });
    return off;
  }, [rescan]);

  // ----------------------------------------------------------------
  // Model operations
  // ----------------------------------------------------------------

  const projectRef = useRef<ProjectRef | null>(null);
  projectRef.current = project;

  const resolveImportPath = useCallback( // [page-model]
    async (targetPath: string): Promise<ImportPaths> => {
      const page = pageStateRef.current.currentPage;
      if (!page?.path) throw new Error("No page open");
      const pr = await ipc.page.importPathFor({
        pagePath: page.path,
        targetPath,
        projectPath: projectRef.current?.path,
      });
      if (!pr.ok) throw new Error(pr.error.message);
      if (!isRecord(pr.value)) return {};
      return {
        relative:
          typeof pr.value.relative === "string" ? pr.value.relative : undefined,
        srcRelative:
          typeof pr.value.srcRelative === "string"
            ? pr.value.srcRelative
            : undefined,
      };
    },
    [],
  );

  // target: {parentId: string|null, index: number} | null (append at end)
  const addComponent = useCallback( // [page-model]
    async (componentName: string, target: MoveTarget) => {
      const comp = insertables.find((c) => c.name === componentName);
      const page = pageStateRef.current.currentPage;
      if (!comp || !page || !comp.path) return;
      const paths = await resolveImportPath(comp.path);
      // A component whose default slot sits in a text context arrives with a
      // word in it, the way an inserted <h1> or <p> does — something on the
      // canvas to aim at. A wrapper whose slot holds blocks (ButtonWrapper,
      // Section) comes in empty: a stray "Text" there is only ever deleted.
      let nodeId = null;
      applyMutation(
        (model) => {
          const result = insertComponent(model, {
            name: comp.name,
            target,
            importPaths: paths,
            slots: comp.slots,
            slotText: !!comp.slotText,
          });
          nodeId = result.nodeId;
          return result;
        },
        { immediate: true },
      );
      if (nodeId) setSelectedId(nodeId);
    },
    [insertables, applyMutation, resolveImportPath],
  );

  // The page values a subtree reads — the props it would need once it's a file
  // of its own. Asked twice (once to show in the dialog, once to act on) and
  // both times of the live model, so nothing can drift between them.
  const propsNeededFor = useCallback((model: PageModel, node: Node) => { // [page-model]
    if (!model || !node) return [];
    const scope = namesInScope(
      model.extraFrontmatter || "",
      model.imports || [],
    );
    for (const v of loopVarsAt(model.nodes, node.id)) scope.add(v);
    // An imported component is carried across as an import, not passed as a prop.
    for (const imp of model.imports || []) scope.delete(imp.name);
    return propsForExtraction(node, scope);
  }, []);

  // Where a component is used, for the palette's instance count. Asked of the
  // project (not the open file) so it covers pages and components alike; the
  // component's own file is left out — a file is not one of its own users.
  const componentUsage = useCallback( // [page-model]
    async (comp: PaletteComponent): Promise<ComponentUsageResult> => {
      if (!projectRef.current?.path) return { files: [] };
      // Reported, never swallowed into an empty list: "we couldn't look" and
      // "it isn't used anywhere" are opposite answers, and the second one is
      // the sort of thing somebody acts on.
      const r = await ipc.component.usage({
        projectPath: projectRef.current.path,
        name: comp.name,
        exclude: typeof comp.path === "string" ? comp.path : undefined,
      });
      if (!r.ok) return { error: r.error.message };
      if (isComponentUsage(r.value)) return r.value ?? { files: [] };
      return { files: [] };
    },
    [],
  );

  // Ask the Components panel to open its convert dialog for the current
  // selection. The panel may not be mounted yet (this is often pressed from the
  // Navigator), and it only notices a request that arrives after it has
  // mounted — so the bump waits a tick for the tab to switch.
  const requestConvert = useCallback(() => { // [workspace]
    setManagerView("manager", "components");
    setTimeout(() => setCreateRequest((n) => n + 1), 0);
  }, []);
  const requestConvertRef = useRef(requestConvert);
  requestConvertRef.current = requestConvert;

  // Whether an element can become a component — the same rule as the panel's
  // convert button, applied to any node rather than the selected one.
  const canConvertNode = useCallback((nodeId: string) => { // [page-model]
    const m = pageStateRef.current.pageState;
    if (
      !m?.editable ||
      !nodeId ||
      nodeId === "layout" ||
      nodeId === "frontmatter"
    )
      return false;
    if (!m.model) return false;
    const node = findNodeById(m.model.nodes, nodeId);
    return !!node && (node.kind === "element" || node.kind === "component");
  }, []);

  // Convert from the Navigator's context menu: the menu was opened on a node
  // that is not necessarily the selected one, so select it first.
  const convertNode = useCallback( // [page-model]
    (nodeId: string) => {
      if (!canConvertNode(nodeId)) return;
      setSelectedId(nodeId);
      requestConvert();
    },
    [canConvertNode, requestConvert],
  );

  // Whether a node is a component instance with a file to unlink it to.
  const canUnlinkNode = useCallback((nodeId: string) => { // [page-model]
    const st = pageStateRef.current.pageState;
    if (!st?.editable || !st.model || !nodeId) return false;
    const node = findNodeById(st.model.nodes, nodeId);
    return (
      !!node &&
      node.kind === "component" &&
      !node.dynamicTag &&
      !node.astroAsset
    );
  }, []);

  // Put a component instance back as the markup it stood for. The component's
  // file is read and its relative imports re-aimed from this page's folder;
  // the rewrite itself is a page mutation, so it undoes like any other edit.
  const unlinkNode = useCallback( // [page-model]
    async (nodeId: string) => {
      const { currentPage: host, pageState: state } = pageStateRef.current;
      const node = state?.model
        ? findNodeById(state.model.nodes, nodeId)
        : null;
      if (!host || !node || !state?.model || !canUnlinkNode(nodeId)) return;
      const model = state.model;
      const spec = (model.imports || []).find(
        (i) => i.name === node.name,
      )?.path;
      let file: string | null = null;
      if (spec) {
        const proj = projectRef.current;
        if (!proj || !host.path) return;
        const rr = await ipc.project.resolveImport({
          projectPath: proj.path,
          fromFile: host.path,
          spec,
        });
        file =
          rr.ok && isRecord(rr.value) && typeof rr.value.path === "string"
            ? rr.value.path
            : null;
      }
      file =
        file ||
        scan.components.find((c) => c.name === node.name)?.path ||
        scan.layouts.find((l) => l.name === node.name)?.path ||
        null;
      if (!file || !/\.astro$/i.test(file)) {
        showToast(
          `<${node.name}> isn't an Astro file, so there is no markup to unlink it to.`,
          "error",
        );
        return;
      }
      const rf = await ipc.page.read(file);
      const readVal = rf.ok && isPageReadResult(rf.value) ? rf.value : null;
      if (!readVal?.editable || !readVal.model || !host.path) {
        showToast(`Couldn't read <${node.name}> to unlink it.`, "error");
        return;
      }
      const cm = readVal.model;
      const imports: PageModel["imports"] = [];
      for (const imp of cm.imports || []) {
        const rb = await ipc.page.rebaseImport({
          fromPagePath: file,
          toPagePath: host.path,
          spec: imp.path,
        });
        const nextPath =
          rb.ok && isRecord(rb.value) && typeof rb.value.path === "string"
            ? rb.value.path
            : imp.path;
        imports.push({ ...imp, path: nextPath });
      }
      // Asked once the component is known to be readable, so a refusal never
      // follows a confirmation.
      const others = countInstancesOf(model.nodes, node.name || "") - 1;
      if (
        !(await confirmDialog({
          title: `Unlink ${node.name}?`,
          body:
            `This replaces <${node.name}> with its own markup, styles and script, so it no longer follows changes to ${node.name}.` +
            (others > 0
              ? ` The other ${others === 1 ? "instance keeps" : `${others} instances keep`} using the component.`
              : "") +
            " You can undo it right after.",
          confirmLabel: "Unlink",
          danger: true,
        }))
      ) {
        return;
      }
      const unlinkBox: { outcome: UnlinkResult | null } = { outcome: null };
      applyMutation(
        (m) => {
          const result = unlinkComponent(m, {
            instanceId: nodeId,
            component: cm,
            imports,
          });
          unlinkBox.outcome = result;
          // An error rides the toast, which applyMutation treats as "nothing
          // changed" — no history entry, no save.
          return result.error
            ? {
                model: result.model,
                toast: { msg: result.error, kind: "error" },
              }
            : { model: result.model };
        },
        { immediate: true },
      );
      const outcome = unlinkBox.outcome;
      if (!outcome || outcome.error) return;
      if (outcome.nodeIds.length) setSelectedId(outcome.nodeIds[0]);
      showToast(
        outcome.warnings.length
          ? `Unlinked ${node.name}. ${outcome.warnings.join(" ")}`
          : `Unlinked ${node.name}`,
        outcome.warnings.length ? "error" : "success",
      );
    },
    [applyMutation, canUnlinkNode, scan.components, scan.layouts, showToast],
  );

  const unlinkNodeRef = useRef(unlinkNode);
  unlinkNodeRef.current = unlinkNode;
  const canUnlinkNodeRef = useRef(canUnlinkNode);
  canUnlinkNodeRef.current = canUnlinkNode;

  // Delete a component's file. Anything still rendering it is left pointing at
  // nothing, so the confirmation says how many places that is — and if the
  // usage scan can't answer, that is said too rather than assumed to be zero.
  const deleteComponent = useCallback( // [page-model]
    async (comp: ScanComponent) => {
      const usage = await componentUsage(comp);
      const files = Array.isArray(usage?.files) ? usage.files : [];
      const total = files.reduce(
        (n: number, f: { count?: number }) => n + (f.count || 0),
        0,
      );
      const body = usage.error
        ? `Couldn't check where <${comp.name}> is used, so pages using it may break. This removes the file from disk.`
        : total
          ? `<${comp.name}> is used ${total} time${total === 1 ? "" : "s"} in ${files.length} file${files.length === 1 ? "" : "s"}. Those will break. This removes the file from disk.`
          : "Nothing uses it. This removes the file from disk.";
      if (
        !(await confirmDialog({
          title: `Delete ${comp.name}?`,
          body,
          confirmLabel: "Delete component",
          danger: true,
        }))
      ) {
        return;
      }
      // Step out first if it is open — the edit stack must not be left holding
      // a file that is gone.
      const stack = editStackRef.current;
      if (stack.some((e) => e.path === comp.path)) {
        const root = stack[0];
        setEditStack([root]);
        await openFile(root);
      }
      const dr = await ipc.page.delete(comp.path);
      if (!dr.ok) {
        showToast(dr.error.message, "error");
        return;
      }
      const proj = projectRef.current;
      if (proj) await rescan(proj.path);
      showToast(`Deleted ${comp.name}`, "success");
    },
    [componentUsage, openFile, rescan, showToast],
  );

  // The instances in the file that's already open — those a click can select
  // rather than navigate to.
  const pageInstancesOf = useCallback((name: string) => { // [page-model]
    const model = pageStateRef.current.pageState?.model;
    if (!model) return [];
    const out: { id: string }[] = [];
    const walk = (list: Node[] | null | undefined) => {
      for (const n of list || []) {
        if (n.kind === "component" && n.name === name) out.push({ id: n.id });
        if (Array.isArray(n.children)) walk(n.children);
      }
    };
    walk(model.nodes);
    return out;
  }, []);

  // Turn what's selected into a component of its own: write the file, then
  // replace the element in the page with an instance of it. The markup MOVES —
  // the page ends up with `<Card />` where the element was — so this is one
  // edit to two files, and the component file is written first: a page that
  // imports a file that isn't there yet is a broken page, however briefly.
  const createComponentFromSelection = useCallback( // [page-model]
    async (
      name: string,
      { withProps = true }: { withProps?: boolean } = {},
    ) => {
      const page = pageStateRef.current.currentPage;
      const model = pageStateRef.current.pageState?.model;
      const node =
        model && selectedIdRef.current
          ? findNodeById(model.nodes, selectedIdRef.current)
          : null;
      if (!page || !model || !node) return;
      const props = withProps ? propsNeededFor(model, node) : [];
      const cr = await ipc.component.create({
        projectPath: projectRef.current?.path,
        pagePath: page.path,
        name,
        nodes: [node],
        imports: model.imports || [],
        props,
      });
      if (!cr.ok) {
        showToast(cr.error.message, "error");
        return;
      }
      if (!isCreatedComponent(cr.value)) {
        showToast("Couldn't create that component.", "error");
        return;
      }
      const created = cr.value;
      if (!page.path) return;
      const pr = await ipc.page.importPathFor({
        pagePath: page.path,
        targetPath: created.path,
        projectPath: projectRef.current?.path,
      });
      const paths: ImportPaths | null =
        pr.ok && isRecord(pr.value)
          ? {
              relative:
                typeof pr.value.relative === "string"
                  ? pr.value.relative
                  : undefined,
              srcRelative:
                typeof pr.value.srcRelative === "string"
                  ? pr.value.srcRelative
                  : undefined,
            }
          : null;
      // The instance passes each value straight back in under its own name.
      // That's what reconnects it: `title` meant the page's title where this
      // markup used to sit, and it still does, one level out.
      let newNodeId = null;
      applyMutation(
        (m) => {
          const result = replaceWithComponent(m, {
            nodeId: node.id,
            name,
            props,
            importPaths: paths,
          });
          newNodeId = result.newNodeId;
          return result;
        },
        { immediate: true },
      );
      if (newNodeId) setSelectedId(newNodeId);
      const proj = projectRef.current;
      if (proj) await rescan(proj.path);
      // Anything left reading the page's scope can't be reconnected on its own
      // — an expression naming something that isn't a value the page holds, or
      // props turned off. The person who just moved it knows what it needs.
      const stranded = usesPageScope(node) && !props.length;
      showToast(
        stranded
          ? `Created ${created.rel} — it reads page data, so it will need props.`
          : props.length
            ? `Created ${created.rel} with ${props.length} prop${props.length === 1 ? "" : "s"}.`
            : `Created ${created.rel}`,
      );
    },
    [applyMutation, propsNeededFor, rescan, showToast],
  );

  // A component from nothing: write the starter file, then step into it the
  // way opening any component does, so the first thing on screen is the new
  // component ready to be edited.
  const createBlankComponent = useCallback( // [page-model]
    async (name: string) => {
      const cr = await ipc.component.create({
        projectPath: projectRef.current?.path,
        pagePath: pageStateRef.current.currentPage?.path,
        name,
        blank: true,
      });
      if (!cr.ok) {
        showToast(cr.error.message, "error");
        return;
      }
      if (!isCreatedComponent(cr.value)) {
        showToast("Couldn't create that component.", "error");
        return;
      }
      const created = cr.value;
      const proj = projectRef.current;
      const freshScan = proj ? await rescan(proj.path) : null;

      const page = pageStateRef.current.currentPage;
      const model = pageStateRef.current.pageState?.model;
      const freshInsertables = freshScan
        ? [...(freshScan.components ?? []), ...(freshScan.layouts ?? [])]
        : null;
      const comp = freshInsertables?.find((c) => c.name === name);
      if (page && model && comp?.path) {
        const selId = selectedIdRef.current;
        const selNode = selId ? findNodeById(model.nodes, selId) : null;
        const selComp =
          selNode?.kind === "component"
            ? freshInsertables?.find((c) => c.name === selNode.name)
            : null;
        const hasDefaultSlot = (selComp?.slots ?? []).includes("default");
        const target: MoveTarget =
          selNode && hasDefaultSlot
            ? {
                parentId: selNode.id,
                index: Array.isArray(selNode.children)
                  ? selNode.children.length
                  : 0,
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
          { immediate: true },
        );
        if (nodeId) setSelectedId(nodeId);
      }

      await openComponent(name, undefined, 0, created.path);
      showToast(
        `Created ${typeof created.rel === "string" ? created.rel : name}`,
      );
    },
    [openComponent, rescan, showToast, resolveImportPath, applyMutation],
  );

  // ----------------------------------------------------------------
  // Clipboard: copy / paste / duplicate nodes
  // ----------------------------------------------------------------

  const nodeClipboardRef = useRef<NodeClipboard | null>(null);

  const cloneWithNewIds = (node: Node): Node => {
    const clone = structuredClone(node);
    const walk = (n: Node) => {
      n.id = newId();
      if (Array.isArray(n.children)) n.children.forEach(walk);
    };
    walk(clone);
    return clone;
  };

  const copyNode = useCallback( // [page-model]
    (nodeId: string) => {
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      const node = findNodeById(state.model.nodes, nodeId);
      if (!node) return;
      nodeClipboardRef.current = {
        node: structuredClone(node),
        // The loop variables this subtree may reference; pasting somewhere
        // they don't exist has to drop those bindings.
        vars: loopVarsAt(state.model.nodes, nodeId),
        // And the code behind it. A `<Card options={jobs}/>` is not just its
        // markup: `jobs` is a const on the page it was copied from, and pasted
        // into another page it names nothing at all. Taken now rather than at
        // paste time, because by then this page may not even be open.
        frontmatter: state.model.extraFrontmatter || "",
        imports: (state.model.imports || []).map((i) => ({
          name: i.name,
          path: i.path,
        })),
        pagePath: pageStateRef.current.currentPage?.path || null,
      };
      showToast(`Copied ${node.name || "text"}`, "success");
    },
    [showToast],
  );

  // Pastes into the current selection when it can host children (a non-void
  // element, or a component with a default slot), otherwise after it (same
  // parent), or at the end of the page. Imports for components in the pasted
  // subtree are added if the target page is missing them (cross-page paste).
  const pasteNode = useCallback(async () => { // [page-model]
    const clip = nodeClipboardRef.current;
    const state = pageStateRef.current.pageState;
    if (!clip || !state?.editable || !state.model) return;
    const model = state.model;

    // Everything the subtree reads: the components it renders and every name in
    // the code hanging off it — `options={jobs}`, a loop's `posts.map`, a
    // condition's test.
    const names = namesUsedIn([clip.node]);
    const knows = (nm: string) =>
      model.imports.some((i) => i.name === nm) ||
      new RegExp(`\\b${nm.replace(/\$/g, "\\$")}\\b`).test(
        model.extraFrontmatter || "",
      );
    const missing = [...names].filter((nm) => !knows(nm));
    // A component this project has is imported from where it actually lives,
    // whatever the page it was copied from called it.
    const resolved: { name: string; paths: ImportPaths }[] = [];
    const byScan = new Set<string>();
    for (const nm of missing) {
      const target = insertables.find((c) => c.name === nm);
      if (target?.path) {
        byScan.add(nm);
        resolved.push({
          name: nm,
          paths: await resolveImportPath(target.path),
        });
      }
    }

    // And what is left is the page's own code: an import of something that is
    // not a component (an image, `getCollection`), or a `const` it declared.
    // Both come across, and a declaration brings whatever it reads in turn.
    const carried = neededFrontmatter({
      names: missing.filter((nm) => !byScan.has(nm)),
      frontmatter: clip.frontmatter || "",
      imports: clip.imports || [],
      has: knows,
    });
    const carriedImports: PageModel["imports"] = [];
    for (const imp of carried.imports) {
      // A relative path means something different from another page's folder.
      let nextPath = imp.path;
      if (clip.pagePath && String(imp.path || "").startsWith(".")) {
        const toPage = pageStateRef.current.currentPage?.path;
        if (toPage) {
          const rb = await ipc.page.rebaseImport({
            fromPagePath: clip.pagePath,
            toPagePath: toPage,
            spec: imp.path,
          });
          if (
            rb.ok &&
            isRecord(rb.value) &&
            typeof rb.value.path === "string"
          ) {
            nextPath = rb.value.path;
          }
        }
      }
      carriedImports.push({ name: imp.name, path: nextPath || imp.path || "" });
    }

    const clone = cloneWithNewIds(clip.node);
    const selId = selectedIdRef.current;
    applyMutation(
      (model) =>
        pasteSubtree(model, {
          node: clone,
          selectedId: selId,
          resolvedImports: resolved,
          carriedImports,
          statements: carried.statements,
          insertables,
        }),
      { immediate: true },
    );

    // Pasted outside the loop it was copied from? Its bindings would throw.
    applyMutation(
      (model) => {
        const inScope = loopVarsAt(model.nodes, clone.id);
        const lost = (clip.vars || []).filter(
          (v: string) => !inScope.includes(v),
        );
        return stripBindingsAt(model, clone.id, lost);
      },
      { immediate: true },
    );
    setSelectedId(clone.id);
    const brought = [
      ...carriedImports.map((i) => i.name),
      ...carried.statements.map((s) => s.name),
    ];
    if (brought.length) {
      showToast(
        `Brought ${brought.map((n) => `\`${n}\``).join(", ")} across from the page it was copied from.`,
        "info",
      );
    }
  }, [applyMutation, insertables, resolveImportPath, showToast]);

  // ----------------------------------------------------------------
  // Insert palette (⌘F / ⌘E) — quick-add components, tags, loops, …
  // ----------------------------------------------------------------

  // Drop workspace fullscreen whenever the dock hides (⌘⇧J, Terminal, hide).
  useEffect(() => { // [workspace]
    if (!codeOpen) setCodeFullscreen(false);
  }, [codeOpen]);

  // Dock toggle listener dispatches through the matcher (#150). Opening one
  // dock closes the other (shared bottom slot). ⌘⇧Enter toggles fullscreen
  // only while the dock is already open (scope: ['code-dock'] in registry).
  // Unscoped modifiers mean these still work while a text field or the dock
  // itself has focus.
  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "toggleCodeFullscreen") {
        e.preventDefault();
        setCodeFullscreen((f) => !f);
      } else if (id === "toggleCodeDock") {
        e.preventDefault();
        setCodeOpen((v) => {
          if (!v) setTermOpen(false);
          return !v;
        });
      } else if (id === "toggleTerminal") {
        e.preventDefault();
        setTermOpen((v) => {
          if (!v) setCodeOpen(false);
          return !v;
        });
      }
    };
    // global-shortcut: the dock commands — toggleTerminal, toggleCodeDock and
    // toggleCodeFullscreen. appModeRef is always current, so the effect
    // registers once and never needs to re-register on mode changes.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [insertOpen, setInsertOpen] = useState(false); // [workspace]

  const [shortcutsOpen, setShortcutsOpen] = useState(false); // [workspace]
  const shortcutsOpenRef = useRef(false);
  shortcutsOpenRef.current = shortcutsOpen;

  const [toursOpen, setToursOpen] = useState(false); // [tour]
  const toursOpenRef = useRef(false);
  toursOpenRef.current = toursOpen;
  const [completedTourIds, setCompletedTourIds] = useState<ReadonlySet<string>>(new Set()); // [tour]
  const tourStoreRef = useRef(localTourCompletionStore());
  const compassButtonRef = useRef<HTMLButtonElement>(null);
  const [tourRunning, setTourRunning] = useState(false); // [tour]
  const [activeTourId, setActiveTourId] = useState<string | null>(null); // [tour]
  const activeTourIdRef = useRef<string | null>(null);
  activeTourIdRef.current = activeTourId;
  const [tourStepIndex, setTourStepIndex] = useState(0); // [tour]
  const tourStepIndexRef = useRef(0);
  tourStepIndexRef.current = tourStepIndex;

  // Bumped after each keyboard-shortcut dispatch so the resolution layout
  // effect re-runs once the newly-opened panel is committed to the DOM.
  const [tourDomTick, setTourDomTick] = useState(0); // [tour]

  // Resolved tour target — computed post-commit via useLayoutEffect so DOM
  // queries see dynamically-mounted elements (e.g. the insert palette).
  const [tourResolved, setTourResolved] = useState<{ // [tour]
    step: TourStep;
    stepIndex: number;
    totalSteps: number;
    element: Element;
    ringElement: Element;
    hint?: string;
  } | null>(null);

  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id !== "showShortcuts") return;
      e.preventDefault();
      if (shortcutsOpenRef.current) {
        setShortcutsOpen(false);
      } else {
        // Applicability: decline to open on top of another modal dialog.
        if (!document.querySelector(MODAL_SELECTOR)) setShortcutsOpen(true);
      }
    };
    // global-shortcut: showShortcuts (⌘/) — dispatches through the matcher;
    // showShortcuts declares no scope terms so it matches regardless of modal state.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => { // [workspace]
    return ipc.menu.on("showShortcuts", () => {
      if (shortcutsOpenRef.current) {
        setShortcutsOpen(false);
      } else if (!document.querySelector(MODAL_SELECTOR)) {
        setShortcutsOpen(true);
      }
    });
  }, []);

  useEffect(() => { // [tour]
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "showTours") return;
      e.preventDefault();
      if (toursOpenRef.current) {
        setToursOpen(false);
      } else if (!document.querySelector(MODAL_SELECTOR)) {
        setCompletedTourIds(
          new Set(TOURS.filter((t) => tourStoreRef.current.hasCompleted(t.id)).map((t) => t.id))
        );
        setToursOpen(true);
      }
    };
    // global-shortcut: showTours (⇧⌘T) — dispatches through the matcher;
    // showTours declares no scope terms so it matches regardless of modal state.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => { // [tour]
    return ipc.menu.on("showTours", () => {
      if (toursOpenRef.current) {
        setToursOpen(false);
      } else if (!document.querySelector(MODAL_SELECTOR)) {
        setCompletedTourIds(
          new Set(TOURS.filter((t) => tourStoreRef.current.hasCompleted(t.id)).map((t) => t.id))
        );
        setToursOpen(true);
      }
    });
  }, []);

  const tourQueryFn = useCallback((selector: string): Element | null => { // [tour]
    const el = document.querySelector(selector);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return (rect.width > 0 && rect.height > 0) ? el : null;
  }, []);

  // Resolve the active tour step post-commit so DOM queries see dynamically-
  // mounted elements (e.g. the insert palette). insertOpen in deps ensures we
  // re-resolve once the palette is in the DOM.
  useLayoutEffect(() => { // [tour]
    if (!tourRunning || !activeTourId) { setTourResolved(null); return; }
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) { setTourResolved(null); return; }
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, tourStoreRef.current);
    if (resolution.kind === 'complete') { setTourResolved(null); return; }
    const resolvedIndex = tour.steps.indexOf(resolution.step);
    const ringEl = resolution.step.ringTarget
      ? (tourQueryFn(resolution.step.ringTarget) ?? resolution.element)
      : resolution.element;
    setTourResolved({
      step: resolution.step,
      stepIndex: resolvedIndex >= 0 ? resolvedIndex : tourStepIndex,
      totalSteps: tour.steps.length,
      element: resolution.element,
      ringElement: ringEl,
      hint: resolution.hint,
    });
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn, insertOpen, tourDomTick]);

  const finishTour = useCallback(() => { // [tour]
    setTourRunning(false);
    setActiveTourId(null);
    setTourStepIndex(0);
    setCompletedTourIds(
      new Set(TOURS.filter((t) => tourStoreRef.current.hasCompleted(t.id)).map((t) => t.id))
    );
  }, []);

  const startTour = useCallback((tourId: string) => { // [tour]
    setActiveTourId(tourId);
    setTourStepIndex(0);
    setTourRunning(true);
    setToursOpen(false);
  }, []);

  const dismissTour = useCallback(() => { // [tour]
    setTourRunning(false);
    setActiveTourId(null);
    setTourStepIndex(0);
  }, []);

  const handleTourNext = useCallback(() => { // [tour]
    const tourId = activeTourIdRef.current;
    if (!tourId) return;
    const tour = TOUR_BY_ID[tourId];
    if (!tour) return;
    const nextIndex = tourStepIndexRef.current + 1;
    const resolution = resolveStep(tour, nextIndex, tourQueryFn, tourStoreRef.current);
    if (resolution.kind === 'complete') {
      finishTour();
    } else {
      setTourStepIndex(nextIndex);
    }
  }, [tourQueryFn, finishTour]);

  const handleTourPrev = useCallback(() => { // [tour]
    setTourStepIndex((i) => Math.max(0, i - 1));
  }, []);

  // Auto-start Getting Started tour on first launch.
  useEffect(() => { // [tour]
    if (isFirstLaunch(tourStoreRef.current)) {
      startTour('gettingStarted');
    }
  }, []);

  // Close any transient tour UI when the tour ends (dismiss or done).
  useEffect(() => { // [tour]
    if (tourRunning) return;
    setInsertOpen(false);
    setCodeOpen(false);
  }, [tourRunning]);

  // When a tour step resolves to its altTarget (panel is closed), fire the
  // step's shortcut so the panel or modal opens and the card can re-anchor to
  // the real target on the next render. Also manages transient UI open/close
  // when navigating between steps.
  useEffect(() => { // [tour]
    if (!tourRunning || !activeTourId) return;
    const tour = TOUR_BY_ID[activeTourId];
    if (!tour || tourStepIndex >= tour.steps.length) return;
    const currentStep = tour.steps[tourStepIndex];
    // Close transient UI from other steps when navigating away.
    if (currentStep?.shortcutId !== 'insert') setInsertOpen(false);
    if (currentStep?.shortcutId !== 'toggleCodeDock') setCodeOpen(false);
    // Code dock is always in the DOM so it never resolves to altTarget —
    // open it directly here instead of waiting for the hint-based path below.
    if (currentStep?.shortcutId === 'toggleCodeDock') {
      setCodeOpen(true);
      return;
    }
    const resolution = resolveStep(tour, tourStepIndex, tourQueryFn, tourStoreRef.current);
    if (resolution.kind !== 'anchored' || !resolution.hint) return;
    const shortcutId = resolution.step.shortcutId;
    if (!shortcutId) return;
    // Insert palette is controlled by React state — synthetic key events won't
    // pass commandIsActive() scope checks, so open it directly.
    if (shortcutId === 'insert') {
      setInsertOpen(true);
      return;
    }
    const entry = BY_ID[shortcutId];
    if (!entry?.keys.length) return;
    const parts = entry.keys[0].split('+');
    const rawKey = parts[parts.length - 1];
    const mods = parts.slice(0, -1);
    const isMac = ipc.platform === 'darwin';
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: rawKey.length === 1 ? rawKey.toLowerCase() : rawKey,
      bubbles: true,
      cancelable: true,
      metaKey: mods.some((m) => m === 'Cmd' || (m === 'CmdOrCtrl' && isMac)),
      ctrlKey: mods.some((m) => m === 'Ctrl' || (m === 'CmdOrCtrl' && !isMac)),
      shiftKey: mods.includes('Shift'),
      altKey: mods.includes('Alt'),
    }));
    // Bump so the resolution useLayoutEffect re-runs once the newly-opened
    // panel is committed, re-anchoring the card to the real target element.
    setTourDomTick((t) => t + 1);
  }, [tourRunning, activeTourId, tourStepIndex, tourQueryFn]);

  // Open requests from the app menu (⌘E accelerator) and from canvas
  // Interface sound. The menu owns the setting, so the app reads it once on
  // load and takes the menu's word for it afterwards; nothing in here decides
  // to make a noise on its own.
  useEffect(() => { // [workspace]
    let live = true;
    ipc.settings.get().then((r) => {
      const sound = r.ok && isRecord(r.value) ? r.value.sound : false;
      if (live) setSoundEnabled(!!sound);
    });
    const off = ipc.menu.on("sound", (on) => setSoundEnabled(!!on));
    return () => {
      live = false;
      off?.();
    };
  }, []);

  // Clicks into the canvas iframe close any open popover (see the module).
  useEffect(() => installIframeDismissBridge(), []); // [canvas]

  useEffect(() => { // [workspace]
    const openViaScope = () => {
      if (!pageStateRef.current.pageState?.editable) return;
      if (
        !commandIsActive("insert", document.activeElement, appModeRef.current)
      )
        return;
      setInsertOpen(true);
    };
    const offMenu = ipc.menu.on("insert", openViaScope);
    // Keys pressed while the canvas holds focus are relayed as avb:keydown.
    // Replay on document so existing listeners resolve them through the matcher —
    // a document-dispatched event bubbles to window, so window listeners see it too.
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "avb:keydown") return;
      const d = e.data;
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: d.key,
          code: d.code,
          metaKey: !!d.metaKey,
          ctrlKey: !!d.ctrlKey,
          altKey: !!d.altKey,
          shiftKey: !!d.shiftKey,
          bubbles: true,
          cancelable: true,
        }),
      );
    };
    window.addEventListener("message", onMsg);
    return () => {
      offMenu();
      window.removeEventListener("message", onMsg);
    };
  }, []);

  // Where a new node goes — see insertTarget.js. The rule lives there so the
  // "why did that land next to the section instead of in it?" answer can be
  // read, and tested, without a running app.
  const insertTargetFor = useCallback( // [page-model]
    (
      model: PageModel,
      selId: string | null | undefined,
      item: InsertItem | InsertSearchItem,
    ) => {
      let insertItemArg: InsertItem = null;
      if (
        item != null &&
        item.type === "component" &&
        typeof item.name === "string"
      ) {
        insertItemArg = { type: "component", name: item.name };
      } else if (item != null && item.type === "element") {
        const tag =
          "tag" in item && typeof item.tag === "string" ? item.tag : null;
        if (tag) insertItemArg = { type: "element", tag };
      }
      // Non element/component insertables are placed with a null item hint —
      // placeInsert only special-cases those two; App builds the node itself.
      return placeInsert(model, selId, insertItemArg, insertables);
    },
    [insertables],
  );

  const insertItem = useCallback( // [page-model]
    (item: InsertSearchItem) => {
      setInsertOpen(false);
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return;
      const target = insertTargetFor(state.model, selectedIdRef.current, item);

      if (item.type === "component") {
        if (typeof item.name === "string") addComponent(item.name, target);
        return;
      }

      // <Image>/<Picture> need `import { … } from 'astro:assets'` — a named
      // import of a virtual module, so there is no file path to resolve the
      // way a project component's is. Self-closing and already valid: Astro
      // throws on an <Image> with no src, so a bare one would swap the canvas
      // for a stack trace the moment it landed.
      if (item.type === "astroAsset") {
        let assetId = null;
        applyMutation(
          (model) => {
            const result = insertAstroAsset(model, {
              name: item.name || "Image",
              target,
            });
            assetId = result.nodeId;
            return result;
          },
          { immediate: true },
        );
        if (assetId) setSelectedId(assetId);
        return;
      }

      const id = newId();
      let node = null;
      if (item.type === "element") {
        const tag = typeof item.tag === "string" ? item.tag : "div";
        const defaults: Record<string, string> = DEFAULT_TEXT;
        const placeholder = defaults[tag];
        node = {
          id,
          kind: "element",
          name: tag,
          props: {},
          children: VOID_ELEMENTS.has(tag)
            ? null
            : placeholder
              ? [{ id: newId(), kind: "text", value: placeholder }]
              : [],
        };
      } else if (item.type === "map") {
        // No source until one is picked in the props panel. An empty literal
        // renders nothing; a placeholder name would throw "x is not defined"
        // and take the preview down the moment the loop lands on the page.
        node = { id, kind: "map", head: "[].map((item) => (", children: [] };
      } else if (item.type === "cond") {
        // `true` until a real test is typed: the then branch renders, so the
        // condition is visible on the canvas the moment it lands.
        //
        // Just the then. Most conditions never want an else, and one that does
        // is a switch away in the props panel — where turning it back off
        // brings the markup home rather than dropping it. Until then there is
        // nothing to choose between, so the tree shows what is inside the
        // condition directly (see branches.js) instead of a row saying "then".
        node = {
          id,
          kind: "cond",
          op: "&&",
          test: "true",
          children: [
            { id: newId(), kind: "branch", name: "then", children: [] },
          ],
        };
      } else if (item.type === "comment") {
        node = { id, kind: "comment", value: " Comment " };
      } else if (item.type === "text") {
        node = { id, kind: "text", value: "Text" };
      } else if (item.type === "expr") {
        node = { id, kind: "expr", value: "{/* code */}" };
      } else if (item.type === "doctype") {
        node = { id, kind: "raw-line", value: "<!doctype html>" };
      } else if (item.type === "style" || item.type === "script") {
        node = { id, kind: "raw", name: item.type, props: {}, inner: "" };
      }
      if (!node) return;
      applyMutation((model) => insertNode(model, node, target), {
        immediate: true,
      });
      setSelectedId(id);
    },
    [insertTargetFor, addComponent, applyMutation],
  );

  // True while the CMS covers the canvas: the page-editing shortcuts below
  // would act on a selection the user can't see.
  const cmsOpenRef = useRef(false);
  cmsOpenRef.current = leftTab === "cms" && (!!cmsRel || !!contentName);

  const cmsOpen = leftTab === "cms" && (!!cmsRel || !!contentName);
  const appMode = useMemo( // [workspace]
    () => ({
      preview: inPreview || !!previewRef,
      cms: cmsOpen,
      codeDock: codeOpen,
      codeFullscreen,
      drilledIn: editStack.length > 1,
    }),
    [
      inPreview,
      previewRef,
      cmsOpen,
      codeOpen,
      codeFullscreen,
      editStack.length,
    ],
  );
  // Kept current every render so the dock-toggle listener closure can always
  // read the latest mode without needing to re-register on every state change.
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;

  // Keyboard: ⌘Y redoes (⌘Z/⇧⌘Z go through the menu); Delete/Backspace
  // removes, ⌘D duplicates — unless the user is typing in a field.
  // ⌘C/⌘V go through the menu on macOS and are handled in the IPC effect.
  useEffect(() => { // [undo]
    const onKeyDown = (e: KeyboardEvent) => {
      switch (matchEvent(e, appModeRef.current)) {
        case "redo": {
          e.preventDefault();
          if (isInTextField(e.target)) {
            void ipc.native.redo();
          } else {
            void redo();
          }
          return;
        }
        case "insert": {
          if (!pageStateRef.current.pageState?.editable) return;
          e.preventDefault();
          setInsertOpen(true);
          return;
        }
        case "makeComponent": {
          if (!pageStateRef.current.pageState?.editable) return;
          if (!selectedIdRef.current || selectedIdRef.current === "frontmatter")
            return;
          e.preventDefault();
          requestConvertRef.current();
          return;
        }
        case "unlinkComponent": {
          const unlinkId = selectedIdRef.current;
          if (!unlinkId || !canUnlinkNodeRef.current(unlinkId)) return;
          e.preventDefault();
          void unlinkNodeRef.current(unlinkId);
          return;
        }
        case "focusClassField": {
          if (!selectedIdRef.current) return;
          e.preventDefault();
          usePanelStore.getState().setView("inspector", "settings");
          setClassFocus((n) => n + 1);
          return;
        }
        case "editCodeForSelection": {
          if (!pageStateRef.current.pageState?.editable) return;
          if (openCodeDockRef.current?.()) e.preventDefault();
          return;
        }
        case "deleteElement": {
          const selId = selectedIdRef.current;
          if (!selId || selId === "frontmatter") return;
          if (!pageStateRef.current.pageState?.editable) return;
          e.preventDefault();
          removeNode(selId);
          return;
        }
        case "duplicateElement": {
          const selId = selectedIdRef.current;
          if (!selId || selId === "frontmatter") return;
          if (!pageStateRef.current.pageState?.editable) return;
          e.preventDefault();
          duplicateNode(selId);
          return;
        }
      }
    };
    // global-shortcut: redo (⌘Y), deleteElement, duplicateElement, insert,
    // makeComponent, editCodeForSelection, focusClassField — dispatched through the matcher.
    // showStylePanel, showSettingsPanel, showPropsPanel — owned by Panel.Rail (inspector).
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [removeNode, duplicateNode, redo]);

  // Application-menu shortcuts: on macOS the native menu consumes ⌘Z/⌘C/⌘V
  // and ⇧⌘Z before the DOM sees them, so those arrive here via IPC instead.
  // ⌘Y is the one binding with no menu item and reaches the keyboard handler
  // instead. The focus check uses isInTextField so SELECT is included (#152).
  useEffect(() => { // [undo]
    const offs = [
      // ⌘Z is a menu accelerator, so the key never reaches the page: whatever
      // this decides is the only undo there is.
      //
      // Typing has its own, and the field is the only thing that knows what was
      // typed — a rename half-finished in a text box is not an entry on the
      // app's stack. So a field gets its own undo handed back to it.
      //
      // Everything else is the app's. It used to run only while a page was open
      // and the CMS was closed, which left every view that ISN'T a page unable
      // to undo anything it had recorded: the variables panel, the assets
      // panel, the CMS itself. A command carries its own inverse and needs no
      // page — and a snapshot without one is dropped rather than applied, which
      // undo already does.
      ipc.menu.on("undo", () => {
        if (isInTextField(document.activeElement)) {
          ipc.native.undo();
          return;
        }
        undo();
      }),
      ipc.menu.on("redo", () => {
        if (isInTextField(document.activeElement)) {
          ipc.native.redo();
          return;
        }
        redo();
      }),
      ipc.menu.on("copy", () => {
        if (
          isInTextField(document.activeElement) ||
          String(window.getSelection() || "")
        ) {
          ipc.native.copy();
          return;
        }
        const selId = selectedIdRef.current;
        if (
          selId &&
          pageStateRef.current.pageState?.editable &&
          !cmsOpenRef.current
        ) {
          copyNode(selId);
        }
      }),
      ipc.menu.on("paste", () => {
        if (isInTextField(document.activeElement)) {
          ipc.native.paste();
          return;
        }
        if (
          nodeClipboardRef.current &&
          pageStateRef.current.pageState?.editable &&
          !cmsOpenRef.current
        ) {
          pasteNode();
        }
      }),
      // ⇧⌘C — the selection's file:line trail, for pasting into an AI chat.
      // Copies markup coordinates, not markup: ⌘C already does the node.
      ipc.menu.on("copySelection", async () => {
        // The lines are read off the file on disk, and typing is saved on a
        // 300 ms debounce — land the pending edit first or they're one edit old.
        await flushSave();
        const res = await ipc.src.copySelection({
          projectPath: projectRef.current?.path,
          keys: selectionKeysRef.current,
        });
        const copied = res.ok && isRecord(res.value) && res.value.ok === true;
        if (copied) showToast("Selection copied — paste it into your AI chat.");
        else showToast("Nothing selected to copy.", "error");
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [undo, redo, copyNode, pasteNode, flushSave, showToast]);

  // ----------------------------------------------------------------
  // Interactive preview mode — browse the site inside the app; on exit,
  // the editor follows whichever page was navigated to.
  // ----------------------------------------------------------------

  const enterPreview = useCallback(() => { // [workspace]
    if (!devUrl) return;
    // Whatever the canvas is showing — which for a dynamic page is one entry's
    // URL, not its pattern. Opening /blog/[...id] asks the dev server for a
    // route no page produces, and it answers with the site's 404, while the
    // URL field (built from the same entry) went on claiming otherwise.
    const path =
      livePathRef.current ||
      routeToPath(
        pageStateRef.current.currentPage?.route || "/",
        trailingSlash,
      );
    previewPathRef.current = path;
    setPreviewSrc(devUrl + path);
    setInPreview(true);
  }, [devUrl, trailingSlash]);

  const exitPreview = useCallback(() => { // [workspace]
    setInPreview(false);
    const raw = previewPathRef.current;
    if (!raw) return;
    let p = raw.split("?")[0].split("#")[0];
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    const page = scan.pages.find((pg) => pg.route === (p || "/"));
    if (page && page.path !== pageStateRef.current.currentPage?.path) {
      selectPage(page);
    }
  }, [scan.pages, selectPage]);

  // Track navigation inside the preview iframe (the preload posts
  // avb:navigated from every loaded frame).
  useEffect(() => { // [workspace]
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type !== "avb:navigated" || !inPreviewRef.current) return;
      const ifr = previewIframeRef.current;
      if (ifr && e.source === ifr.contentWindow) {
        previewPathRef.current = e.data.path;
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // Escape exits preview mode.
  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "exitPreview") return;
      e.preventDefault();
      if (previewRef) exitCommitPreview();
      else exitPreview();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: exitPreview.
    return () => document.removeEventListener("keydown", onKey);
  }, [exitPreview, exitCommitPreview, previewRef]);

  // global-shortcut: enterPreview (⌘⇧V), openInBrowser (⌘⇧B),
  // reloadPreview (⌥R), gitCommit (⌘⇧G).
  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      const id = matchEvent(e, appModeRef.current);
      if (id === "enterPreview") {
        e.preventDefault();
        enterPreview();
      } else if (id === "openInBrowser") {
        e.preventDefault();
        if (liveUrlRef.current) ipc.shell.openExternal(liveUrlRef.current);
      } else if (id === "reloadPreview") {
        e.preventDefault();
        setRefreshKey((k) => k + 1);
      } else if (id === "gitCommit") {
        e.preventDefault();
        setCommitRequest((n) => n + 1);
      }
    };
    document.addEventListener("keydown", onKey); // global-shortcut: enterPreview, openInBrowser, reloadPreview, gitCommit.
    return () => document.removeEventListener("keydown", onKey);
  }, [enterPreview]);

  // Escape restores code-dock fullscreen even from an editor. Preview still
  // wins (scope). ⌘F find (`.cm-panel`) keeps Esc first — stays with the
  // listener, not the matcher, so the find panel does not need a scope term.
  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      const findOpen = !!document.querySelector(".code-dock.on .cm-panel");
      if (findOpen) return;
      if (matchEvent(e, appModeRef.current) !== "exitCodeFullscreen") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setCodeFullscreen(false);
    };
    // Capture so CodeMirror cannot swallow Esc (simplifySelection) before
    // we restore.
    document.addEventListener("keydown", onKey, true); // global-shortcut: exitCodeFullscreen.
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);

  // Escape backs out of a drilled-into component, one level at a time.
  useEffect(() => { // [workspace]
    const onKey = (e: KeyboardEvent) => {
      if (matchEvent(e, appModeRef.current) !== "backOutOfComponent") return;
      e.preventDefault();
      closeComponent();
    };
    document.addEventListener("keydown", onKey); // global-shortcut: backOutOfComponent.
    return () => document.removeEventListener("keydown", onKey);
  }, [closeComponent]);

  // The route list is written by the dev server as it resolves its routes, so
  // it is read once the server is up — and again after a rescan, since adding
  // a page of your own changes what the list holds.
  useEffect(() => { // [page-model]
    if (!project || devStatus !== "on") {
      setInjectedRoutes([]);
      return;
    }
    let live = true;
    ipc.project.injectedRoutes({ projectPath: project.path }).then((r) => {
      if (live)
        setInjectedRoutes(
          r.ok && isRecord(r.value) && Array.isArray(r.value.routes)
            ? r.value.routes.filter(
                (x): x is { route: string; from?: string } =>
                  isRecord(x) && typeof x.route === "string",
              )
            : [],
        );
    });
    return () => {
      live = false;
    };
  }, [project, devStatus, scan.pages.length]);

  // A dynamic page ([slug].astro) has a route pattern, not a URL. Ask the dev
  // server which concrete paths its getStaticPaths produces, so the canvas can
  // show one of them instead of a 404. Static pages never reach the fetch.
  useEffect(() => { // [page-model]
    const entry = editStack[0] || currentPage;
    const route = entry?.route;
    if (
      !project ||
      !entry ||
      !route?.includes("[") ||
      devStatus !== "on" ||
      !devUrl
    ) {
      setDynamicPaths([]);
      return undefined;
    }
    let live = true;
    ipc.page
      .dynamicPaths({ projectPath: project.path, pagePath: entry.path, devUrl })
      .then((r) => {
        if (!live) return;
        if (!r.ok) {
          setDynamicPaths([]);
          return;
        }
        const entries =
          isRecord(r.value) && Array.isArray(r.value.entries)
            ? r.value.entries.filter((x): x is DynamicEntry => isRecord(x))
            : [];
        setDynamicPaths(entries);
        // Keep showing the same entry across reloads where we can — the
        // params are what identify it, not its position in the list.
        setDynamicIndex((i) => (i < entries.length ? i : 0));
        const dynErr =
          isRecord(r.value) && typeof r.value.error === "string"
            ? r.value.error
            : null;
        if (dynErr) setDynamicError(dynErr);
        else setDynamicError(null);
      });
    return () => {
      live = false;
    };
    // Frontmatter rather than the whole pageState: getStaticPaths lives there,
    // and depending on the model would re-run a collection query on every
    // keystroke in the page body.
  }, [
    project,
    editStack,
    currentPage,
    devStatus,
    devUrl,
    pageState?.model?.extraFrontmatter,
  ]);

  // What one entry of each collection this file reads actually holds — the
  // sample values the binding picker shows beside a field's name. Only the dev
  // server can run the project's loaders, so without one the picker falls back
  // to whatever the source alone says.
  useEffect(() => { // [page-model]
    setCollectionSamples({});
    sampleAskedRef.current = new Set();
  }, [project?.path]);
  useEffect(() => { // [page-model]
    if (!project?.path) return undefined;
    let live = true;
    ipc.content.collections(project.path).then((r) => {
      if (!live) return;
      const cols = (() => {
        const emptyCols: CollectionInfo[] = [];
        if (!(r.ok && isRecord(r.value) && Array.isArray(r.value.collections)))
          return emptyCols;
        const cols: CollectionInfo[] = [];
        for (const c of r.value.collections) {
          if (!isRecord(c) || typeof c.name !== "string") continue;
          cols.push({
            name: c.name,
            count: typeof c.count === "number" ? c.count : undefined,
          });
        }
        return cols;
      })();
      setCollections(cols);
    });
    const off = ipc.cms.onChanged(() => {
      ipc.content.collections(project.path).then((r) => {
        if (!live) return;
        const cols = (() => {
          const emptyCols: CollectionInfo[] = [];
          if (
            !(r.ok && isRecord(r.value) && Array.isArray(r.value.collections))
          )
            return emptyCols;
          const cols: CollectionInfo[] = [];
          for (const c of r.value.collections) {
            if (!isRecord(c) || typeof c.name !== "string") continue;
            cols.push({
              name: c.name,
              count: typeof c.count === "number" ? c.count : undefined,
            });
          }
          return cols;
        })();
        setCollections(cols);
      });
    });
    return () => {
      live = false;
      off?.();
    };
  }, [project?.path]);
  useEffect(() => { // [page-model]
    if (!devUrl || devStatus !== "on") return undefined;
    const frontmatter = pageState?.model?.extraFrontmatter || "";
    // The entry on the canvas, which is what a reference in this file resolves
    // AGAINST — this post's author, not the collection's first.
    const props =
      currentPage?.kind === "component"
        ? null
        : dynamicPaths[dynamicIndex]?.props || null;
    const wanted = [
      ...collectionsInScope(frontmatter).map((name) => ({ key: name, name })),
      ...referencesInScope(frontmatter, props).map((r) => ({
        key: r.key,
        name: r.collection,
        id: r.id,
      })),
    ].filter((w) => !(w.key in collectionSamples));
    if (!wanted.length) return undefined;
    let live = true;
    Promise.all(
      wanted.map((w) =>
        ipc.content
          .sampleEntry({
            devUrl,
            name: w.name,
            ...("id" in w && w.id != null ? { id: w.id } : {}),
          })
          .then((r) => [
            w.key,
            r.ok && isRecord(r.value) ? (r.value.entry ?? null) : null,
          ]),
      ),
    )
      .then((pairs) => {
        if (live)
          setCollectionSamples((prev) => ({
            ...prev,
            ...Object.fromEntries(pairs),
          }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [
    pageState?.model?.extraFrontmatter,
    devUrl,
    devStatus,
    collectionSamples,
    dynamicPaths,
    dynamicIndex,
    currentPage,
  ]);

  // Takes back the queries it wrote, once the page stops using them: delete the
  // last chip reading a collection and its `const … = await getCollection(…)`
  // goes too, rather than leaving a query fetching content for nobody.
  //
  // Three things keep this safe. Only queries carrying AtomCrafter's own marker are
  // considered, so a hand-written one is never touched. "Used" is tested
  // against the whole node tree as text, which over-detects rather than
  // under-detects — the wrong answer here is deleting something live. And it
  // waits for a pause in typing, because a half-typed name reads as unused.
  useEffect(() => { // [page-model]
    const current = pageState?.model;
    if (!current?.extraFrontmatter?.includes(QUERY_MARK)) return undefined;
    const timer = setTimeout(() => {
      const focused = document.activeElement;
      if (
        focused?.closest?.(
          ".props-field, .rich-content, .bind-input, .expr-input, .attr-editor",
        )
      )
        return;
      // Detection and prune live in pageModel; skip apply when nothing is dead
      // so we do not push a no-op history entry.
      const peek = removeDeadQueries(current);
      if (peek.model === current) return;
      applyMutation((m) => removeDeadQueries(m));
    }, 2000);
    return () => clearTimeout(timer);
  }, [pageState?.model, applyMutation]);

  // The welcome screen's thumbnails are taken in the main process now, from
  // the project's home page rendered in a window of its own (see
  // electron/thumbs.js). Photographing this window was what put the editor's
  // own panels — and whatever page and scroll position the user left — into
  // the picture that is supposed to show the site.

  // The comment sitting directly above a node. The navigator folds it into
  // that node's row rather than giving it one of its own, and the props panel
  // edits it there — so a section's label and its note stay together.
  const commentAbove = (model: PageModel, nodeId: string) => {
    if (!model || !nodeId) return null;
    const found = findParentList(model, nodeId);
    if (!found || found.index === 0) return null;
    const prev = found.list[found.index - 1];
    return prev && prev.kind === "comment" ? prev : null;
  };

  // Typing a bare class in the style panel's selector box puts it on the
  // element too — a rule for a class the element doesn't carry would never
  // apply. Where it goes depends on how the element's classes are written: a
  // plain `class`, a `class:list`, a template literal (see classAttr.js). An
  // element whose class is some other expression is code we would have to
  // understand to extend, so that one is said out loud rather than dropped.
  const addClassToNode = useCallback( // [page-model]
    (nodeId: string, className: string) => {
      const clean = String(className || "").trim();
      if (!nodeId || !clean) return;
      applyMutation((model) => addClass(model, nodeId, clean), {
        immediate: true,
      });
    },
    [applyMutation],
  );

  // Writes an asset pick into a prop. The root decides the form:
  //
  //   public/  served as-is → a URL string, src="/hero.png"
  //   src/     built and optimised → an ESM import, src={hero}
  //
  // The src/ form is the one Astro wants for <Image>: it carries the file's
  // real dimensions, so nothing has to be typed in and MissingImageDimension
  // can't happen. An element gets `hero.src` instead — a plain <img> needs the
  // URL out of the imported object, not the object.
  const setAssetProp = useCallback( // [page-model]
    async (nodeId: string, propName: string, picked: unknown) => {
      const { pageState: state, currentPage: page } = pageStateRef.current;
      if (!state?.editable || !state.model || !page) return;
      if (!isRecord(picked) || typeof picked.rel !== "string") return;
      const withoutRoot = picked.rel.split("/").slice(1).join("/");
      if (picked.root !== "src") {
        setProp(
          nodeId,
          propName,
          { type: "string", value: "/" + withoutRoot },
          true,
        );
        return;
      }
      const abs =
        typeof picked.abs === "string"
          ? picked.abs
          : `${projectRef.current?.path || ""}/${picked.rel}`;
      const ipr = await ipc.page.importPathFor({
        pagePath: page.path,
        targetPath: abs,
        projectPath: projectRef.current?.path,
      });
      if (!ipr.ok || !isRecord(ipr.value)) return;
      const paths: ImportPaths = {
        relative:
          typeof ipr.value.relative === "string"
            ? ipr.value.relative
            : undefined,
        srcRelative:
          typeof ipr.value.srcRelative === "string"
            ? ipr.value.srcRelative
            : undefined,
      };
      // Reuse the binding if this file is already imported — importing the
      // same asset twice under two names is just noise. Picking a second
      // image over a first leaves the first one's import behind with nothing
      // pointing at it (pruneImports inside the mutation).
      applyMutation(
        (model) =>
          setSrcAssetProp(model, {
            nodeId,
            propName,
            paths,
            withoutRoot,
          }),
        { immediate: true },
      );
    },
    [applyMutation, setProp],
  );

  const changeNodeKind = useCallback( // [page-model]
    async (nodeId: string, newTag: string) => {
      const name = String(newTag || "").trim();
      if (!/^[A-Z][\w$]*$/.test(name)) return false;
      const state = pageStateRef.current.pageState;
      if (!state?.editable || !state.model) return false;
      const already = (state.model.imports || []).some((i) => i.name === name);
      const comp = insertables.find((c) => c.name === name);
      const asset = ASTRO_ASSETS.some((a) => a.name === name);
      if (!already && !comp && !asset) return false;
      const paths =
        comp && !already ? await resolveImportPath(comp.path) : null;
      applyChangeNodeKind(
        nodeId,
        name,
        paths
          ? {
              importPath:
                chooseImportPath(state.model, paths) || paths.relative || "",
            }
          : undefined,
      );
      return true;
    },
    [insertables, resolveImportPath, applyChangeNodeKind],
  );

  const layoutSeq = useRef(0);
  const changeLayout = useCallback( // [page-model]
    async (layoutName: string) => {
      const seq = ++layoutSeq.current;
      const format = pageStateRef.current.pageState?.model?.format;
      const isMd = format === "md" || format === "mdx";
      if (isMd) {
        const layout = layoutName
          ? scan.layouts.find((l) => l.name === layoutName)
          : null;
        if (layoutName && !layout) return;
        const rel = layout
          ? (await resolveImportPath(layout.path)).relative
          : null;
        if (seq !== layoutSeq.current) return;
        applyChangeLayout(
          layoutName && layout
            ? {
                name: layout.name,
                importPath: rel || "",
                relativePath: rel || "",
              }
            : null,
        );
        return;
      }
      if (!layoutName) {
        applyChangeLayout(null);
        return;
      }
      const layout = scan.layouts.find((l) => l.name === layoutName);
      if (!layout) return;
      const paths = await resolveImportPath(layout.path);
      if (seq !== layoutSeq.current) return;
      const model = pageStateRef.current.pageState?.model;
      if (!model) return;
      applyChangeLayout({
        name: layout.name,
        importPath: chooseImportPath(model, paths) || paths.relative || "",
      });
    },
    [scan.layouts, resolveImportPath, applyChangeLayout],
  );

  // ----------------------------------------------------------------
  // Page management
  // ----------------------------------------------------------------

  const createPage = useCallback( // [page-model]
    async (name: string, layoutName?: string | null) => {
      if (!project) return;
      const layout = scan.layouts.find((l) => l.name === layoutName) || null;
      const cp = await ipc.page.create({
        projectPath: project.path,
        name,
        layout,
      });
      if (!cp.ok) {
        showToast(cp.error.message, "error");
        return;
      }
      const pagePath =
        isRecord(cp.value) && typeof cp.value.pagePath === "string"
          ? cp.value.pagePath
          : null;
      if (!pagePath) return;
      const result = await rescan(project.path);
      if (!result) return;
      const page = result.pages.find((p) => p.path === pagePath);
      if (page) selectPage(page);
      showToast(`Created ${name}.astro`, "success");
    },
    [project, scan.layouts, rescan, selectPage, showToast],
  );

  const deletePage = useCallback( // [page-model]
    async (page: ScanPage) => {
      if (!project) return;
      if (
        !(await confirmDialog({
          title: `Delete ${page.name}?`,
          body: "This removes the file from disk. It can be brought back from History if it was saved in a version.",
          confirmLabel: "Delete page",
          danger: true,
        }))
      ) {
        return;
      }
      const dp = await ipc.page.delete(page.path);
      if (!dp.ok) {
        showToast(dp.error.message, "error");
        return;
      }
      if (!project) return;
      const result = await rescan(project.path);
      if (!result) return;
      if (currentPage?.path === page.path) {
        const next = result.pages[0] || null;
        if (next) selectPage(next);
        else {
          setCurrentPage(null);
          setPageState(null);
        }
      }
      showToast(`Deleted ${page.name}`, "success");
    },
    [project, currentPage, rescan, selectPage, showToast],
  );

  // Moves/renames a page (drag between folders, inline rename). `to` is the
  // new path relative to src/pages including the extension.
  const movePageTo = useCallback( // [page-model]
    async (page: { path: string; name: string }, to: string) => {
      if (!project) return;
      const mp = await ipc.page.move({
        projectPath: project.path,
        from: page.path,
        to,
      });
      if (!mp.ok) {
        showToast(mp.error.message, "error");
        return;
      }
      const newPath =
        isRecord(mp.value) && typeof mp.value.newPath === "string"
          ? mp.value.newPath
          : null;
      if (!newPath) return;
      const result = await rescan(project.path);
      if (!result) return;
      if (pageStateRef.current.currentPage?.path === page.path) {
        const np = result.pages.find((p) => p.path === newPath);
        if (np) selectPage(np);
      }
    },
    [project, rescan, selectPage, showToast],
  );

  // Creates an (empty) folder with a placeholder name; the panel opens an
  // inline rename right after. Returns the created folder's name.
  const createPageFolder = useCallback(async () => { // [page-model]
    if (!project) return null;
    const existing = new Set(scan.pageFolders || []);
    let name = "new-folder";
    for (let i = 2; existing.has(name); i++) name = `new-folder-${i}`;
    const cfr = await ipc.page.createFolder({
      projectPath: project.path,
      dir: name,
    });
    if (!cfr.ok) {
      showToast(cfr.error.message, "error");
      return null;
    }
    await rescan(project.path);
    return name;
  }, [project, scan, rescan, showToast]);

  const renamePageFolder = useCallback( // [page-model]
    async (from: string, to: string) => {
      if (!project) return;
      const rfr = await ipc.page.renameFolder({
        projectPath: project.path,
        from,
        to,
      });
      if (!rfr.ok) {
        showToast(rfr.error.message, "error");
        return;
      }
      const result = await rescan(project.path);
      if (!result) return;
      // Re-select the current page if it lived inside the renamed folder.
      const cur = pageStateRef.current.currentPage;
      if (cur && !result.pages.some((p) => p.path === cur.path)) {
        const newName = cur.name.startsWith(from + "/")
          ? to + cur.name.slice(from.length)
          : null;
        const np = newName && result.pages.find((p) => p.name === newName);
        if (np) selectPage(np);
      }
    },
    [project, rescan, selectPage, showToast],
  );

  const deletePageFolder = useCallback( // [page-model]
    async (dir: string, pageCount: number) => {
      if (!project) return;
      const inside = pageCount
        ? `the ${pageCount} page${pageCount === 1 ? "" : "s"} inside it and `
        : "";
      if (
        !(await confirmDialog({
          title: `Delete the folder “${dir}”?`,
          body: `This removes ${inside}the folder from disk.`,
          confirmLabel: "Delete folder",
          danger: true,
        }))
      ) {
        return;
      }
      const dfr = await ipc.page.deleteFolder({
        projectPath: project.path,
        dir,
      });
      if (!dfr.ok) {
        showToast(dfr.error.message, "error");
        return;
      }
      const result = await rescan(project.path);
      if (!result) return;
      const cur = pageStateRef.current.currentPage;
      if (cur && !result.pages.some((p) => p.path === cur.path)) {
        const next = result.pages[0] || null;
        if (next) selectPage(next);
        else {
          setCurrentPage(null);
          setPageState(null);
        }
      }
    },
    [project, rescan, selectPage, showToast],
  );

  // ----------------------------------------------------------------
  // Selection helpers
  // ----------------------------------------------------------------

  const model = pageState?.editable ? pageState.model : null;

  // Track canvas mutations while the code dock is open for conflict detection.
  useEffect(() => { // [canvas]
    if (codeOpenRef.current) setCanvasSeq((s) => s + 1);
  }, [model]);

  // The frontmatter as one editable code block (imports + everything else,
  // matching how the file is serialized).
  const frontmatterCode = model
    ? [
        ...serializeImportLines(model.imports),
        ...(model.extraFrontmatter ? ["", model.extraFrontmatter] : []),
      ].join("\n")
    : "";

  // One entry of a collection, asked for when someone opens it in the picker.
  // The ref is what stops a row that has no answer from asking again forever.
  const requestCollectionSample = (name: string) => {
    if (!name || !devUrl || devStatus !== "on") return;
    if (sampleAskedRef.current.has(name)) return;
    sampleAskedRef.current.add(name);
    ipc.content.sampleEntry({ devUrl, name }).then((r) =>
      setCollectionSamples((prev) => ({
        ...prev,
        [name]: r.ok && isRecord(r.value) ? (r.value.entry ?? null) : null,
      })),
    );
  };

  // Binding to a collection this page doesn't read yet: the query that fetches
  // it is written here, and the binding then names it like any other value.
  // A query already targeting that collection is reused — one page asking the
  // same content twice is a page doing the same work twice.
  const ensureCollectionQuery = (collection: string) => {
    // Peek for the name (and skip work when the query already exists), then
    // apply through the page-model seam so App does not own the recipe body.
    // When there is no model yet, still return the auto name the binding would
    // use — same as the pre-relocate helper.
    if (!model) {
      return autoQueryName(collection, namesInScope("", []));
    }
    const peek = ensureCollectionQueryModel(model, collection);
    if (peek.model !== model) {
      applyMutation((m) => ensureCollectionQueryModel(m, collection));
    }
    return peek.name;
  };

  const selectedNode =
    model && selectedId
      ? selectedId === "frontmatter"
        ? { id: "frontmatter", kind: "frontmatter", value: frontmatterCode }
        : findNodeById(model.nodes, selectedId)
      : null;

  // Selecting a component instance or the layout lands on Settings (its props,
  // slots and layout controls live there), not Style. Keyed on the selection
  // changing, so the user can still switch tabs afterwards.
  const animLabel =
    typeof selectedNode?.tag === "string"
      ? selectedNode.tag
      : selectedNode?.name || null;
  const anim = useAnimations(animLabel); // PROTOTYPE
  const selectsComponentOrLayout =
    selectedId === "layout" || selectedNode?.kind === "component";
  useEffect(() => { // [selection]
    if (!selectedId) return;
    if (selectsComponentOrLayout) {
      usePanelStore.getState().setView("inspector", "props");
    } else {
      const current = usePanelStore.getState().inspector.view;
      if (current === "props") usePanelStore.getState().setView("inspector", "settings");
    }
  }, [selectedId, selectsComponentOrLayout]);


  // What the Components panel's create button would act on: the name to suggest
  // for the selected element, or why there's nothing to make a component from.
  const createFrom = useMemo(() => { // [selection]
    if (!pageState?.editable)
      return { reason: "Open a page to make components from it." };
    if (!selectedNode)
      return { reason: "Select an element on the canvas first." };
    const node = selectedNode;
    if (node.kind === "text" || node.kind === "expr") {
      return { reason: "Select the element around this, not the text itself." };
    }
    if (node.kind === "frontmatter")
      return { reason: "Select an element on the canvas first." };
    if (node.id === "layout")
      return { reason: "A layout is already a component of its own." };
    if (node.kind !== "element" && node.kind !== "component") {
      return { reason: "Select an element on the canvas first." };
    }
    // Its first class is the name it already goes by — `.project-card` is a
    // better guess at a component name than `Div`. The tag is the fallback.
    const first =
      namesIn(node.props?.class)[0] ||
      namesIn(node.props?.["class:list"])[0] ||
      "";
    return {
      name: toComponentName(first) || toComponentName(node.name) || "Component",
      label: `<${node.name}>`,
      // The page values it reads, which the new component can take as props.
      props: model ? propsNeededFor(model, node) : [],
    };
  }, [pageState?.editable, selectedNode, model, propsNeededFor]);

  // Rendered classes describe one element, and the canvas can only say what the
  // NEW selection's are a frame or two later. Two ways to spend that gap, and
  // both used to be wrong in one direction:
  //
  //   clear at once   the selector field empties and then refills, so every
  //                   click on the canvas flickers through a blank panel.
  //   keep the old    the field is briefly wrong rather than briefly empty,
  //                   which is steadier to look at — but if the report never
  //                   comes (an element the page doesn't render has no classes
  //                   to report) the wrong ones would sit there for good.
  //
  // So: keep the old ones, and only fall back to empty if nothing has arrived
  // by the time the gap stops being a gap. In practice the report lands first
  // and the timer never fires.
  useEffect(() => { // [selection]
    if (classesForRef.current === selectedId) return undefined;
    const t = setTimeout(
      () => setSelectedClasses((prev) => (prev.length ? [] : prev)),
      600,
    );
    return () => clearTimeout(t);
  }, [selectedId, classesTick]);

  const layoutNode = model ? findNodeById(model.nodes, "layout") : null;
  // The page may import its layout under any local name (e.g. `import Layout
  // from '../layouts/BaseLayout.astro'`) — resolve the wrapper back to a
  // scanned layout file name for display, pickers, and schema lookup.
  const currentLayoutName = (() => {
    // Markdown names its layout by path in frontmatter rather than wrapping
    // the page in a node, so the picker reads it from there.
    if (model?.format === "md" || model?.format === "mdx") {
      // Read back out of the frontmatter text, not a cached field: editing
      // that text by hand has to move the picker too.
      const m = (model?.extraFrontmatter || "").match(
        /^[ \t]*layout[ \t]*:[ \t]*(.+?)[ \t]*$/m,
      );
      const base = m?.[1]
        .replace(/^['"]|['"]$/g, "")
        .split("/")
        .pop()
        ?.replace(/\.astro$/i, "");
      return base && scan.layouts.some((l) => l.name === base) ? base : "";
    }
    if (!layoutNode) return "";
    const imp = (model?.imports || []).find((i) => i.name === layoutNode.name);
    const base = imp?.path
      .split("/")
      .pop()
      ?.replace(/\.astro$/i, "");
    if (base && scan.layouts.some((l) => l.name === base)) return base;
    return layoutNode.name;
  })();
  // A component whose Props extends HTMLAttributes<"tag"> also accepts that
  // element's built-in attributes — merge them in after its own props.
  const schemaFor = (
    entry: unknown,
  ): { name: string; [key: string]: unknown }[] => {
    if (!isRecord(entry)) return [];
    const ownRaw = entry.schema;
    const own: { name: string; [key: string]: unknown }[] = Array.isArray(
      ownRaw,
    )
      ? ownRaw.filter(
          (f): f is { name: string; [key: string]: unknown } =>
            isRecord(f) && typeof f.name === "string",
        )
      : [];
    const ownNames = new Set(own.map((f) => f.name));
    const extendsTag =
      typeof entry.extendsTag === "string" ? entry.extendsTag : null;
    const inherited = extendsTag
      ? getElementSchema(extendsTag).filter((f) => !ownNames.has(f.name))
      : [];
    // A component that spreads `...rest` passes class straight through to
    // whatever it renders, so styling one is a normal thing to want — give it
    // the same class field an element has rather than making the user add it
    // by hand in Attributes.
    const passesClass =
      Boolean(entry.hasRest) &&
      !own.some((f) => /^class(Name|es)?$/i.test(f.name)) &&
      !inherited.some((f) => f.name === "class");
    return [
      ...own,
      ...(passesClass
        ? [{ name: "class", type: "string", optional: true }]
        : []),
      ...inherited.map((f) => ({ ...f, name: f.name })),
    ];
  };
  // Every element takes a class, and it's the field people reach for most —
  // but it lives in the global attributes, not in any tag's own schema, so it
  // only appeared once something had already set one. Given first place, right
  // under the tag, on anything that renders an element.
  const withClassField = (
    fields: readonly { name: string }[] | null | undefined,
  ): { name: string; [key: string]: unknown }[] => {
    const list = (fields ? [...fields] : []).map((f) => ({ ...f }));
    return list.some((f) => f.name === "class")
      ? list
      : [{ name: "class", type: "string", optional: true }, ...list];
  };

  const selectedSchema =
    selectedNode && selectedNode.kind !== "text"
      ? selectedId === "layout"
        ? schemaFor(scan.layouts.find((l) => l.name === currentLayoutName))
        : selectedNode.kind === "element"
          ? withClassField(getElementSchema(selectedNode.name))
          : selectedNode.dynamicTag
            ? // `<Tag>` from `const Tag = tag` renders a real element, so it
              // takes a class the same way one does.
              withClassField([])
            : schemaFor(
                selectedNode.astroAsset
                  ? astroAssetDef(selectedNode.name)
                  : insertables.find((c) => c.name === selectedNode.name),
              )
      : [];

  // Slots offered by the selected node's parent (the component or layout the
  // node is slotted into) — turns the `slot` attribute into a dropdown.
  let slotOptions: string[] | null = null;
  if (model && selectedNode && selectedId && selectedId !== "layout") {
    const parent = findParentNode(model.nodes, selectedId);
    if (parent) {
      if (parent.id === "layout") {
        slotOptions =
          scan.layouts.find((l) => l.name === currentLayoutName)?.slots || null;
      } else if (parent.kind === "component") {
        const slots = insertables.find((c) => c.name === parent.name)?.slots;
        slotOptions = Array.isArray(slots)
          ? slots.filter((s): s is string => typeof s === "string")
          : null;
      }
    }
  }

  // In-scope data at the selection: the file's frontmatter declarations and
  // imports, plus the item/index variables of every enclosing loop. Feeds the
  // loop editor's source list and the content editor's expression chips.
  const loopContext =
    model && selectedNode && selectedId
      ? {
          frontmatter: model.extraFrontmatter || "",
          imports: model.imports || [],
          ancestorHeads: (ancestorChain(model.nodes, selectedId) || [])
            .slice(0, -1)
            .filter((n) => n.kind === "map")
            .map((n) => (typeof n.head === "string" ? n.head : undefined))
            .filter((h): h is string => typeof h === "string"),
        }
      : null;
  // PropsPanel's BindCtx types `imports` as source text; the richer object below
  // is still what the data picker reads at runtime (excess fields).

  // What the instance being edited is given.
  //
  // A component opened from the canvas is being looked at in one place, with
  // one set of props — and the panel knew them only by name and type, so a
  // field showing `{heading}` could not say what heading was. The instance
  // says: it is in the file this one was opened from, at the focused path, and
  // the page's own scope is what its expressions come to.
  const [instanceProps, setInstanceProps] = useState<Record< // [selection]
    string,
    unknown
  > | null>(null);
  const focusOf =
    currentPage?.kind === "component" ? currentPage.focusPath : null;
  const hostFile = editStack.length > 1 ? editStack[0] : null;
  useEffect(() => {
    if (!focusOf || !hostFile || !hostFile.path) {
      setInstanceProps(null);
      return undefined;
    }
    const hostFilePath = hostFile.path;
    let dropped = false;
    void (async () => {
      try {
        const rh = await ipc.page.read(hostFilePath);
        const hostModel =
          rh.ok && isPageReadResult(rh.value) ? rh.value.model : null;
        if (dropped || !hostModel) return;
        const trail = (String(focusOf).split("|").pop() || "0")
          .split(".")
          .map(Number);
        const instance = nodeAtPath(hostModel.nodes, trail);
        if (!instance) {
          setInstanceProps(null);
          return;
        }
        // The scope at the instance: the file's frontmatter, and the loops
        // around it — `project` inside `projects.map(…)` is what its props are
        // written against.
        const chain = ancestorChain(hostModel.nodes, instance.id) || [];
        setInstanceProps(
          resolveInstanceProps(instance, {
            frontmatter: hostModel.extraFrontmatter || "",
            imports: hostModel.imports || [],
            ancestorHeads: chain
              .slice(0, -1)
              .filter((n) => n.kind === "map")
              .map((n) => n.head)
              .filter((h): h is string => typeof h === "string"),
            collectionSamples,
            collections,
          }),
        );
      } catch {
        if (!dropped) setInstanceProps(null);
      }
    })();
    return () => {
      dropped = true;
    };
  }, [focusOf, hostFile?.path, collectionSamples, collections]);

  // Link settings (href fields): pages to link to and the ids on this page
  // that anchor links can target.
  const sectionIds: string[] = [];
  if (model) {
    const walkIds = (list: Node[] | null | undefined) =>
      list?.forEach((n: Node) => {
        const idv = n.props?.id;
        if (idv && idv.type === "string" && typeof idv.value === "string")
          sectionIds.push(idv.value);
        if (Array.isArray(n.children)) walkIds(n.children);
      });
    walkIds(model.nodes);
  }
  const linkContext = { pages: scan.pages, sectionIds };

  // A class the source can't resolve — `class:list={["button_wrap", …]}` —
  // leaves a node named after its tag, or after a variable in the case of a
  // dynamic `<Tag>`. The page reports what each node rendered with, so the
  // breadcrumb and the canvas chip can say the same thing the navigator does.
  const liveLabel = (n: Node, fromSource: string) => {
    if (fromSource && fromSource !== n.name) return fromSource;
    const live = liveClassesById?.get(n.id);
    return live?.length ? live[0] : fromSource;
  };

  // What the Tag field offers: every HTML tag, the project's components,
  // Astro's own, and anything this page's frontmatter already imports — which
  // is how `<AstroLogo />` from an imported .svg becomes reachable.
  // Each option carries what it is, so the list can wear the same icons the
  // insert palette does — a tag, a component, a layout, one of Astro's.
  const tagOptions = React.useMemo(() => { // [page-model]
    type TagKind = "element" | "component" | "layout" | "astroAsset";
    const out: { name: string; kind?: TagKind }[] = [];
    const seen = new Set<string>();
    const add = (name: string, kind?: TagKind) => {
      if (!name || seen.has(name)) return;
      seen.add(name);
      out.push({ name, kind });
    };
    for (const t of HTML_TAGS) add(t, "element");
    for (const c of insertables)
      add(c.name, c.isLayout ? "layout" : "component");
    for (const a of ASTRO_ASSETS) add(a.name, "astroAsset");
    for (const i of model?.imports || []) add(i.name, "component");
    return out;
  }, [insertables, model]);

  // Breadcrumb trail for the canvas toolbar: page → ancestors → selection.
  const crumbLabel = (n: Node) => {
    if (n.id === "layout") return currentLayoutName || n.name;
    switch (n.kind) {
      case "text":
        return "text";
      case "comment":
        return "comment";
      case "expr":
        return "code";
      case "map": {
        const head = typeof n.head === "string" ? n.head : "";
        const at = head.indexOf(".map");
        return at > 0 ? head.slice(0, at + 4) : "loop";
      }
      case "cond":
        return `if ${n.test}`;
      case "branch":
        return n.name === "else" ? "else" : "then";
      case "element":
      case "raw":
        // First class wins; fall back to the bare tag when the element has
        // none. Reads `class:list` too, so a component's inner elements are
        // named the same way the navigator names them.
        return liveLabel(n, elementLabel(n));
      default:
        // `<Tag>` from `const Tag = tag` renders a real element and its name
        // is a variable, so the class it rendered with names it better.
        if (n.dynamicTag) return liveLabel(n, elementLabel(n));
        return n.name;
    }
  };
  // Floating CodeWindow is file-only (assets / imported symbols). .astro
  // frontmatter / style / script / HTML route into the code dock (#104).
  const isFileWin = codeWin?.kind === "file";
  // eslint-disable-next-line local/no-unvalidated-assertion
  const isStagedWin = isFileWin && !!(codeWin as CodeWin & { staged?: boolean })?.staged;
  const codeWinValue = isFileWin ? (isStagedWin ? (codeWinBuffer ?? fileText) : fileText) : null;

  // Enter / “Edit code”: open the code dock.
  const openCodeDock = () => {
    setTermOpen(false);
    setCodeOpen(true);
    return true;
  };
  // Read by the keydown effect, which is set up long before this exists.
  openCodeDockRef.current = openCodeDock;

  // Opens a public/ text file in the floating editor.
  const openAssetFile = useCallback( // [workspace]
    async ({ rel, name }: { rel: string; name: string }) => {
      if (!project) return;
      const ra = await ipc.assets.readText({ projectPath: project.path, rel });
      if (!ra.ok || !isRecord(ra.value) || typeof ra.value.text !== "string") {
        showToast(
          ra.ok ? "Couldn't read that file." : ra.error.message,
          "error",
        );
        return;
      }
      const text = ra.value.text;
      setFileText(text);
      setCodeWin({
        kind: "file",
        rel,
        title: name,
        language: /\.css$/i.test(name) ? "css" : "javascript",
      });
    },
    [project, showToast],
  );

  // Opens the file an imported symbol is defined in, on its declaration —
  // `{FOOTER_LINKS}` on the page, the array itself in src/consts.ts. Values
  // declared in this file's own frontmatter never come here: those are edited
  // in place, in the panel (see the props panel's source popup).
  const openSymbolFile = useCallback( // [workspace]
    async (name: string) => {
      if (!project) return false;
      const imp = findImportOf(frontmatterCode, name);
      if (!imp) return false;
      const stack = editStackRef.current;
      const fromFile = stack[stack.length - 1]?.path || currentPage?.path;
      if (!fromFile) return false;
      const rr = await ipc.src.readSymbolSource({
        projectPath: project.path,
        fromFile,
        spec: imp.spec,
        name,
      });
      if (!rr.ok) {
        showToast(rr.error.message, "error");
        return false;
      }
      const r = isRecord(rr.value) ? rr.value : null;
      if (
        !r ||
        r.ok !== true ||
        typeof r.text !== "string" ||
        typeof r.rel !== "string"
      ) {
        showToast(
          r && r.reason === "too-large"
            ? "That file is too large to edit in the app."
            : `Couldn't find where ${name} is defined (${imp.spec}).`,
          "error",
        );
        return false;
      }
      setFileText(r.text);
      setCodeWin({
        kind: "file",
        area: "src",
        rel: r.rel,
        title: r.rel,
        language: /\.css$/i.test(r.rel) ? "css" : "javascript",
        revealLine: typeof r.line === "number" ? r.line : undefined,
      });
      return true;
    },
    [project, frontmatterCode, currentPage, showToast],
  );

  const openImportFile = useCallback( // [workspace]
    async (spec: string) => {
      if (!project || !currentPage || !currentPage.path) return;
      const rp = await ipc.src.resolvePath({
        projectPath: project.path,
        fromFile: currentPage.path,
        spec,
      });
      if (!rp.ok || !rp.value?.ok) {
        showToast(`Couldn't resolve ${spec}`, "error");
        return;
      }
      // eslint-disable-next-line local/no-unvalidated-assertion
      const rel: string = rp.value.rel as string;
      const absPath = `${project.path}/${rel}`;
      const ext = rel.slice(rel.lastIndexOf('.'));
      let text = '';
      if (ext === '.css') {
        const r = await ipc.style.readFile(absPath);
        if (!r.ok || typeof r.value?.css !== 'string') {
          showToast(`Couldn't read ${rel}`, "error");
          return;
        }
        // eslint-disable-next-line local/no-unvalidated-assertion
        text = r.value.css as string;
      } else if (ext === '.astro') {
        const r = await ipc.page.read(absPath);
        if (!r.ok || !isPageReadResult(r.value) || typeof r.value.source !== 'string') {
          showToast(`Couldn't read ${rel}`, "error");
          return;
        }
        text = r.value.source;
      } else {
        const r = await ipc.src.readText({ projectPath: project.path, rel });
        if (!r.ok || !isRecord(r.value) || typeof r.value.text !== 'string') {
          showToast(`Couldn't read ${rel}`, "error");
          return;
        }
        text = r.value.text;
      }
      const filename = rel.slice(rel.lastIndexOf('/') + 1);
      const language = ext === '.css' ? 'css' : ext === '.astro' ? 'astro' : 'javascript';
      setFileText(text);
      setCodeWinBuffer(null);
      setCodeWin({
        kind: 'file',
        rel,
        title: filename,
        language,
        staged: true,
        writeMode: ext === '.css' ? 'style' : ext === '.astro' ? 'page' : 'src',
        absPath,
      });
    },
    [project, currentPage, showToast],
  );

  // File edits stream to disk (debounced) — the dev server picks them up.
  const fileSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setAssetFileText = useCallback( // [workspace]
    (text: string) => {
      setFileText(text);
      if (!codeWin || codeWin.kind !== "file") return;
      const { rel, area } = codeWin;
      // Source files live anywhere in the project; assets are rooted in public/.
      const write = area === "src" ? ipc.src.writeText : ipc.assets.writeText;
      if (fileSaveTimer.current != null) clearTimeout(fileSaveTimer.current);
      fileSaveTimer.current = setTimeout(() => {
        const proj = project;
        if (!proj) return;
        write({ projectPath: proj.path, rel, text }).then((r) => {
          if (!r.ok) showToast(`Save failed: ${r.error.message}`, "error");
        });
      }, 300);
    },
    [codeWin, project, showToast],
  );


  const commitCodeWin = useCallback(async () => { // [workspace]
    if (!codeWin || !codeWinBuffer || !project) return;
    // eslint-disable-next-line local/no-unvalidated-assertion
    const { writeMode, rel, absPath } = codeWin as CodeWin & { writeMode?: string; absPath?: string };
    const text = codeWinBuffer;
    if (writeMode === 'style' && absPath) {
      const r = await ipc.style.writeFile({ filePath: absPath, css: text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, "error"); return; }
    } else if (writeMode === 'page' && absPath) {
      const r = await ipc.page.writeRaw({ pagePath: absPath, source: text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, "error"); return; }
    } else {
      const r = await ipc.src.writeText({ projectPath: project.path, rel, text });
      if (!r.ok) { showToast(`Save failed: ${r.error.message}`, "error"); return; }
    }
    setFileText(text);
    setCodeWinBuffer(null);
  }, [codeWin, codeWinBuffer, project, showToast]);

  const editedRel = (() => {
    const top = editStack.length > 1 ? editStack[editStack.length - 1] : null;
    if (!top?.path || !project?.path) return null;
    return top.path.replace(project.path + "/", "");
  })();

  // The reported classes, keyed by node id — same walk as the render report,
  // so a path only has to be resolved once.
  const liveClassesById = React.useMemo( // [canvas]
    () =>
      nodeClasses && model
        ? classesByNodeId(
            nodeClasses,
            model.nodes,
            editedRel ? `${editedRel}|` : "",
          )
        : null,
    [nodeClasses, model, editedRel],
  );

  // The file being edited, relative to src/ — how the CMS addresses a page's
  // own data (`pages/index.astro#rotatingWords`).
  const openFileSrcRel = (() => {
    const p = editStack[editStack.length - 1]?.path || currentPage?.path;
    if (!p || !project?.path) return null;
    const rel = p.startsWith(project.path + "/")
      ? p.slice(project.path.length + 1)
      : p;
    return rel.startsWith("src/") ? rel.slice(4) : rel;
  })();

  // A marker path may arrive namespaced (src/…/Card.astro|0.1). The index trail
  // after the pipe is what addresses a node in the open file's tree.
  const trailOf = (p: string) =>
    String(p).split("|").pop()!.split(".").map(Number);
  // An edit renumbers paths, so a report from before it describes nodes that
  // have since moved. Drop it and show nothing until the page has re-rendered
  // and said so again — a marker on the wrong row is worse than none.
  useEffect(() => { // [canvas]
    setRenderedPaths(null);
    setNodeStates(null);
    setNodeClasses(null);
  }, [model]);

  // What the spacing box is pointing at, drawn over the selected element on the
  // canvas — see spacingBands.js.
  const [spacingHover, setSpacingHover] = useState<AppSpacingHover | null>( // [canvas]
    null,
  );

  const crumbs: AppCrumb[] = [];
  if (currentPage)
    crumbs.push({
      id: "",
      label: currentPage.name.replace(/\.(astro|md)$/i, ""),
    });
  if (model && selectedId === "frontmatter") {
    crumbs.push({ id: "frontmatter", label: "Frontmatter" });
  } else if (model && selectedId) {
    const chain = ancestorChain(model.nodes, selectedId) || [];
    // A then has no row in the navigator, so the trail doesn't name it either —
    // "if command › then › hero-command" said "then" to no one (see
    // branches.js).
    crumbs.push(
      ...chain
        .filter((n, i) => n !== thenBranch(chain[i - 1]))
        .map((n) => ({ id: n.id, label: crumbLabel(n) || n.name || n.kind })),
    );
  }

  // Canvas outlines: nodes are addressed by their index path in the tree
  // (matching the marker paths the dev server's plugin injects).
  // While a component is open the tree is that component's file, not the
  // page, so ask in that file's namespace — the plugin marks every .astro
  // under src with one. The canvas still shows the page, where those markers
  // appear once per instance, so every instance outlines.
  // Which nodes put nothing on the page, as ids. A node counts as rendering if
  // it rendered something itself OR anything under it did: a layout wraps
  // <html>, so its own markers are split across <head> and <body> and never
  // pair up, but its children measure fine — without the ancestor closure it
  // would read as empty. Everything left over really did produce nothing,
  // including nodes inside a component that never evaluated its slot, whose
  // markers were never emitted at all.
  const emptyNodeIds = React.useMemo(() => { // [canvas]
    if (!renderedPaths || !model) return null;
    const prefix = editedRel ? `${editedRel}|` : "";
    const live = new Set<string>();
    for (const p of renderedPaths) {
      const local = prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
      const parts = local.split(".");
      for (let i = parts.length; i > 0; i--)
        live.add(parts.slice(0, i).join("."));
    }
    // Only kinds where "renders nothing" is a fact about the page. A comment,
    // the frontmatter row or a doctype line never renders and saying so on
    // every one of them would be noise.
    const MARKABLE = new Set(["element", "component", "map"]);
    // …and neither <Fragment> nor <slot> ever puts an element on the page, so
    // there is nothing for the page to report about them and nothing to carry
    // their path. What they hold answers for them: children of either are
    // marked, and a live child makes its ancestors live. `<Fragment set:html>`
    // has no children to speak up, which is exactly the case where the panel
    // cannot tell — and saying "renders nothing" is the wrong half to guess.
    const answers = (n: Node) => MARKABLE.has(n.kind) && rendersOwnElement(n);
    const ids = new Set<string>();
    // An inline run — words with <a>, <strong>, <span> among them — is written
    // as one line, and markers inside it would render as spaces, so nothing in
    // there carries one. The page therefore says nothing about those nodes,
    // which is not the same as saying they rendered nothing: `unmarked` keeps
    // a link sitting in a sentence from being reported as invisible.
    const walk = (list: Node[], trail: number[], unmarked: boolean) => {
      list.forEach((n: Node, i: number) => {
        const t = [...trail, i];
        if (!unmarked && answers(n) && !live.has(t.join("."))) ids.add(n.id);
        if (Array.isArray(n.children))
          walk(n.children, t, unmarked || isInlineRun(n.children));
      });
    };
    walk(model.nodes, [], false);
    return ids;
  }, [renderedPaths, model, editedRel]);

  // The reported paths as node ids, so the navigator can mark rows without
  // knowing anything about index paths.
  const stateIds = React.useMemo(() => { // [canvas]
    const empty = { hidden: new Set<string>(), inert: new Set<string>() };
    if (!nodeStates || !model) return empty;
    const prefix = editedRel ? `${editedRel}|` : "";
    const local = (p: string) =>
      prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
    const byPath = new Map<string, string>();
    const walk = (list: Node[], trail: number[]) => {
      list.forEach((n: Node, i: number) => {
        const t = [...trail, i];
        byPath.set(t.join("."), n.id);
        if (Array.isArray(n.children)) walk(n.children, t);
      });
    };
    walk(model.nodes, []);
    const ids = (paths: Iterable<string> | null | undefined) => {
      const set = new Set<string>();
      for (const p of paths || []) {
        const id = byPath.get(local(p));
        if (id) set.add(id);
      }
      return set;
    };
    return { hidden: ids(nodeStates.hidden), inert: ids(nodeStates.inert) };
  }, [nodeStates, model, editedRel]);

  const pathFor = (id: string | null | undefined) => {
    if (!id) return null;
    if (!model || !id) return null;
    const trail = pathOfNode(model.nodes, id);
    if (!trail) return null;
    const path = trail.join(".");
    return editedRel ? `${editedRel}|${path}` : path;
  };
  // The right panel stays on whichever tab the user picked, whatever gets
  // selected next. (S / D switch it by hand.)

  // What ⇧⌘C copies: the route an editor would take to reach the selection —
  // the page, the instance of each component drilled into on the way down,
  // then the node itself — so an agent reading it lands on the markup the user
  // is looking at, not on some other use of the same component. With nothing
  // selected the open file alone still says where the user is.
  //
  // Deliberately "<file>#<index path>" rather than a marker path: a marker is
  // namespaced only when it names a component, and every entry here needs to
  // say which file it belongs to. The file is the one open at that level of the
  // stack, so it's read from the stack rather than parsed out of the key.
  // Through a ref because the menu handler is bound long before this is in scope.
  const relOf = (abs: string | null | undefined) => {
    if (!abs || !project?.path) return null;
    return abs.replace(project.path + "/", "");
  };
  const openRel = relOf(currentPage?.path);
  const leafTrail =
    model && selectedId ? pathOfNode(model.nodes, selectedId) : null;
  selectionKeysRef.current = !openRel
    ? []
    : [
        ...editStack
          .slice(1)
          .map((entry, i) => {
            const host = relOf(editStack[i]?.path);
            return entry.hostKey && host
              ? `${host}#${trailOf(entry.hostKey).join(".")}`
              : null;
          })
          .filter((x): x is string => typeof x === "string"),
        selectedId === "frontmatter"
          ? `${openRel}#frontmatter`
          : leafTrail
            ? `${openRel}#${leafTrail.join(".")}`
            : `${openRel}#`,
      ];

  const overlayInfo = (p: string) => {
    if (!model || !p) return null;
    const n = nodeAtPath(model.nodes, trailOf(p));
    if (!n) return null;
    const label =
      n.id === "layout" ? currentLayoutName || n.name : crumbLabel(n);
    // A dynamic tag renders an element, so it shouldn't wear the component
    // colour on the canvas either.
    const kind =
      n.kind === "component" && !n.dynamicTag
        ? "component"
        : n.kind === "map" || n.kind === "cond" || n.kind === "branch"
          ? "map"
          : "element";
    // The tag drives the overlay's icon, so it matches the Navigator row.
    const tag = n.kind === "element" || n.kind === "raw" ? n.name : null;
    return {
      label,
      kind,
      tag,
      astroAsset: !!n.astroAsset,
      dynamicTag: !!n.dynamicTag,
      nodeKind: n.kind,
      isLayout: n.id === "layout",
      bound: kind === "element" && isDataBound(n),
    };
  };

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------

  if (!project) {
    // welcome-mode floats the title bar over the start screen so the
    // interactive backdrop runs edge to edge, behind the window controls.
    return (
      <div className="app welcome-mode">
        <div className="titlebar">
          <span className="spacer" />
        </div>
        <WelcomeScreen
          onOpen={loadProject}
          setBusy={setBusy}
          showToast={showToast}
        />
        {busy && <BusyOverlay message={busy} />}
        {toast && <Toast toast={toast} />}
        <ConfirmHost />
      </div>
    );
  }

  // The canvas always renders the page — editing a component just dims
  // everything outside the instance being worked on.
  const pageEntry = editStack[0] || currentPage;
  const patternRoute = pageEntry?.route;
  const focusPath =
    currentPage?.kind === "component" ? currentPage.focusPath : null;
  const focusOcc =
    currentPage?.kind === "component" ? (currentPage.focusOcc ?? 0) : 0;
  // The focus routes clicks either way; this says whether it also draws.
  const focusWhole =
    currentPage?.kind === "component" && !!currentPage.focusWhole;
  // A dynamic page's route is a pattern, not a URL — /posts/[slug] is a 404.
  // Preview one of the entries it actually stands for; `dynamicEntry` is which.
  const dynamicEntry = dynamicPaths[dynamicIndex] || null;

  // What the binding picker shows: the names in scope, plus the DATA behind
  // them wherever the app can see it. Two sources, and between them a designer
  // gets real values rather than a list of identifiers:
  //   the entry on the canvas — getStaticPaths' props ARE Astro.props for a
  //     dynamic route, so `post.data.title` shows this post's actual title
  //   this file's own `interface Props` — no values, but every prop still says
  //     what it is, which is all a component outside a page can offer
  const editedEntry =
    insertables.find((c) => c.path === currentPage?.path) || null;
  const bindContext = loopContext && {
    ...loopContext,
    // A component's frontmatter is not the page's, so the page's entry is not
    // its data. What it does have is the instance it was opened from, whose
    // props are its Astro.props — the values it is rendering with right now.
    propsSample:
      currentPage?.kind === "component"
        ? instanceProps
        : dynamicEntry?.props || null,
    propsSchema: schemaFor(editedEntry),
    collectionSamples,
    collections,
    // Opening a collection in the picker asks for one entry of it; nothing is
    // fetched for collections nobody looks at.
    onNeedSample: requestCollectionSample,
    // Picking from a collection this page doesn't read yet writes the query
    // that fetches it, and answers with the name it ended up under.
    ensureQuery: ensureCollectionQuery,
    // Stepping through a dynamic route's entries from inside the picker. It is
    // the SAME index the canvas renders against, so moving it previews the page
    // against other content and re-reads the sample values at once — which is
    // the point: you are checking a layout against real data, not one post.
    entryNav:
      dynamicPaths.length > 1
        ? {
            index: dynamicIndex,
            count: dynamicPaths.length,
            label:
              typeof dynamicEntry?.label === "string" ? dynamicEntry.label : "",
            onStep: (dir: number) =>
              setDynamicIndex(
                (i) => (i + dir + dynamicPaths.length) % dynamicPaths.length,
              ),
          }
        : undefined,
  };
  // With no page selected and none to select — a project whose routes all come
  // from an integration, before one is picked — the dev server is still serving
  // a site. Show its root rather than an empty canvas: something running should
  // look like it is running.
  const rootFallback =
    !patternRoute && !scan.pages.length && devStatus === "on" ? "/" : null;
  const pageRoute = dynamicEntry
    ? dynamicEntry.route
    : patternRoute || rootFallback;
  const pageUrlPath = pageRoute ? routeToPath(pageRoute, trailingSlash) : null;
  livePathRef.current = pageUrlPath;
  const liveUrl = devUrl && pageUrlPath ? devUrl + pageUrlPath : null;
  liveUrlRef.current = liveUrl;
  // The old version is served by its own dev server, on the same route the
  // editor is on, so switching in and out is a like-for-like comparison.
  const oldVersionUrl =
    previewInfo && pageUrlPath ? previewInfo.url + pageUrlPath : null;

  // Prop schema vs instance props (#393). Schema is edited on the left Prop
  // Schema rail for the open definition only. Settings stays on instance props
  // + Content; nested selection while drilled in gets a trail + Open schema CTA.
  const propSchemaFile = definitionPath;
  const propSchemaFileLabel = propSchemaFile
    ? (String(propSchemaFile).split("/").pop() ?? "")
    : "";
  const nestedInstanceDefinition =
    definitionOpen && selectedId === "layout"
      ? scan.layouts.find((l) => l.name === currentLayoutName) || null
      : definitionOpen && selectedNode?.kind === "component" && model
        ? definitionOf(model, selectedNode, insertables)
        : null;
  const nestedTrail =
    definitionOpen && nestedInstanceDefinition
      ? {
          definitionLabel:
            propSchemaFileLabel || currentPage?.name || "definition",
          instanceLabel:
            selectedId === "layout"
              ? currentLayoutName || nestedInstanceDefinition.name
              : selectedNode?.name || nestedInstanceDefinition.name,
        }
      : null;
  const openNestedSchema = () => {
    if (!nestedTrail) return;
    if (selectedId === "layout" && currentLayoutName) {
      void openComponent(currentLayoutName, pathFor("layout"));
      return;
    }
    if (selectedNode?.kind === "component" && selectedNode.name && selectedId) {
      void openComponent(selectedNode.name, pathFor(selectedId));
    }
  };

  return (
    <AppModeContext.Provider value={appMode}>
      <div
        className={`app${codeOpen && codeFullscreen ? " code-fullscreen" : ""}`}
      >
        <div className="titlebar">
          <span className="app-title">{project.name}</span>
          <span className="spacer" />
          {editStack.length > 1 ? (
            <ShortcutTooltip commandId="backOutOfComponent" side="bottom">
              <button
                className="page-switch-btn comp-back"
                aria-label={BY_ID["backOutOfComponent"].label}
                onClick={closeComponent}
              >
                <ChevronLeftIcon size={13} />
                <span className="comp-back-sep" />
                <ElementComponentIcon size={13} />
                <span className="page-switch-label">{currentPage?.name}</span>
              </button>
            </ShortcutTooltip>
          ) : (
            <PageSwitcher
              pages={scan.pages}
              currentPage={
                currentPage?.path && typeof currentPage.route === "string"
                  ? {
                      name: currentPage.name,
                      route: currentPage.route,
                      path: currentPage.path,
                    }
                  : null
              }
              onSelect={selectPage}
            />
          )}
          <div className="url-group">
            <span
              className={`status-dot ${devStatus === "on" ? "on" : devStatus === "starting" ? "starting" : "off"}`}
              title={`Dev server: ${devStatus}`}
            />
            <ShortcutTooltip commandId="reloadPreview" side="bottom">
              <button
                className="ghost"
                disabled={!liveUrl}
                onClick={() => setRefreshKey((k) => k + 1)}
              >
                <RefreshIcon size={13} />
              </button>
            </ShortcutTooltip>
            {/* A real input, not a label: the URL is something you copy out and
              something you type a route into. Focus selects it all, so one
              click and ⌘C gets the whole thing. */}
            <input
              className="url"
              spellCheck={false}
              value={urlDraft ?? liveUrl ?? ""}
              placeholder={
                devStatus === "starting"
                  ? "Starting Astro dev server…"
                  : "Preview offline"
              }
              readOnly={!liveUrl}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setUrlDraft(e.target.value)}
              onBlur={() => setUrlDraft(null)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setUrlDraft(null);
                  e.currentTarget.blur();
                  return;
                }
                if (e.key !== "Enter") return;
                e.currentTarget.blur();
                goToUrl(e.currentTarget.value);
              }}
            />
            {/* Which entry of a dynamic route the canvas is showing. The template
              is what gets edited either way — this only changes the data it's
              rendered against. */}
            {patternRoute?.includes("[") && (
              <DynamicPicker
                entries={dynamicPaths.map((e) => ({
                  label:
                    typeof e.label === "string"
                      ? e.label
                      : String(e.route || ""),
                }))}
                index={dynamicIndex}
                onPick={setDynamicIndex}
                error={dynamicError}
                pattern={patternRoute}
              />
            )}
          </div>
          <ShortcutTooltip commandId="showTours" side="bottom">
            <button
              ref={compassButtonRef}
              className={`titlebar-btn ${toursOpen || tourRunning ? "on" : ""}`}
              aria-label="Tours"
              onClick={() => {
                if (toursOpen) {
                  setToursOpen(false);
                } else {
                  setCompletedTourIds(
                    new Set(
                      TOURS.filter((t) => tourStoreRef.current.hasCompleted(t.id)).map(
                        (t) => t.id
                      )
                    )
                  );
                  setToursOpen(true);
                }
              }}
            >
              <CompassIcon size={14} />
            </button>
          </ShortcutTooltip>
          <span className="spacer" />
          {/* Both ways of viewing the site, kept together. */}
          <div className="titlebar-actions">
            <FloatingDelayGroup
              delay={{ open: TOOLTIP_OPEN_DELAY, close: TOOLTIP_CLOSE_DELAY }}
              timeoutMs={TOOLTIP_WARMUP_MS}
            >
              <ShortcutTooltip
                commandId="toggleCodeDock"
                label={codeOpen ? "Hide Code" : "Show Code"}
                side="bottom"
              >
                <button
                  data-tour="code-dock-trigger"
                  className={`titlebar-btn ${codeOpen ? "on" : ""}`}
                  aria-label={codeOpen ? "Hide Code" : "Show Code"}
                  onClick={() => {
                    setCodeOpen((v) => {
                      if (!v) {
                        setTermOpen(false);
                        setAnimOpen(false);
                      }
                      return !v;
                    });
                  }}
                >
                  <CodeIcon size={14} />
                </button>
              </ShortcutTooltip>
              <ShortcutTooltip
                commandId="toggleTerminal"
                label={termOpen ? "Hide Terminal" : "Show Terminal"}
                side="bottom"
              >
                <button
                  className={`titlebar-btn ${termOpen ? "on" : ""}`}
                  aria-label={termOpen ? "Hide Terminal" : "Show Terminal"}
                  onClick={() => {
                    setTermOpen((v) => {
                      if (!v) {
                        setCodeOpen(false);
                        setAnimOpen(false);
                      }
                      return !v;
                    });
                  }}
                >
                  <TerminalIcon size={14} />
                </button>
              </ShortcutTooltip>
              {/* Placeholder: no command in the registry yet, so a plain tooltip. */}
              <Tooltip content="Animations (prototype)" side="bottom">
                <button
                  className={`titlebar-btn ${animOpen ? "on" : ""}`}
                  aria-label="Animations"
                  onClick={() => {
                    if (!animOpen) {
                      setCodeOpen(false);
                      setTermOpen(false);
                    }
                    setAnimOpen((v) => !v);
                  }}
                >
                  <PlayIcon size={14} />
                </button>
              </Tooltip>
            </FloatingDelayGroup>
            <div className="titlebar-divider" role="separator" />
            {/* Two things put the canvas into a state you are looking at rather
              than working in — the interactive preview, and an older version —
              and this button is where both of them end. Lit for either, so it
              is never on while the only button that turns it off looks idle. */}
            <ShortcutTooltip
              commandId="enterPreview"
              label={
                previewRef
                  ? "Back to now"
                  : inPreview
                    ? "Exit preview"
                    : undefined
              }
              side="bottom"
            >
              <button
                className={`titlebar-btn preview-btn ${inPreview || previewRef ? "on" : ""}`}
                aria-label={
                  previewRef
                    ? "Back to now"
                    : inPreview
                      ? "Exit preview"
                      : "Preview the site"
                }
                disabled={!devUrl}
                onClick={() =>
                  previewRef
                    ? exitCommitPreview()
                    : inPreview
                      ? exitPreview()
                      : enterPreview()
                }
              >
                <PreviewIcon size={15} />
              </button>
            </ShortcutTooltip>
            <ShortcutTooltip commandId="openInBrowser" side="bottom">
              <button
                className="titlebar-btn"
                aria-label="Open in Browser"
                disabled={!liveUrl}
                onClick={() => {
                  if (liveUrl) ipc.shell.openExternal(liveUrl);
                }}
              >
                <ExternalIcon size={14} />
              </button>
            </ShortcutTooltip>
          </div>
          <GitChip
            project={project}
            showToast={showToast}
            flushSave={flushSave}
            onWorktreeChanged={reloadFromDisk}
            commitRequest={commitRequest}
          />
        </div>

        <div className="main">
          <Panel name="manager">
            <Panel.Rail
              groups={managerGroups}
              footer={
                <ShortcutTooltip commandId="showShortcuts" side="left" align="center">
                  <Button
                    className="rail-btn-foot"
                    icon={<KeyboardIcon size={20} />}
                    active={shortcutsOpen}
                    aria-label="Keyboard Shortcuts"
                    onClick={() => setShortcutsOpen((v) => !v)}
                  />
                </ShortcutTooltip>
              }
            />
            <Panel.View id="pages" data-tour="pages-panel">
                  <PagesPanel
                    scan={scan}
                    currentPage={
                      currentPage?.path && typeof currentPage.route === "string"
                        ? {
                            path: currentPage.path,
                            name: currentPage.name,
                            route: currentPage.route,
                          }
                        : null
                    }
                    injectedRoutes={injectedRoutes}
                    onSelectRoute={selectRoute}
                    onSelect={selectPage}
                    onCreate={createPage}
                    onDelete={deletePage}
                    onRescan={() => rescan(project.path)}
                    onMovePage={movePageTo}
                    onCreateFolder={createPageFolder}
                    onRenameFolder={renamePageFolder}
                    onDeleteFolder={deletePageFolder}
                  />
            </Panel.View>
            <Panel.View id="navigator" data-tour="navigator-panel">
                  <StructurePanel
                    pageState={pageState}
                    currentPage={currentPage}
                    layouts={scan.layouts}
                    currentLayoutName={currentLayoutName}
                    selectedId={selectedId}
                    emptyNodeIds={emptyNodeIds}
                    hiddenNodeIds={stateIds.hidden}
                    inertNodeIds={stateIds.inert}
                    liveClassesById={liveClassesById}
                    revealTick={revealTick}
                    onSelect={setSelectedId}
                    onHoverNode={setHoverNodeId}
                    onOpenComponent={(name, id) =>
                      openComponent(name, pathFor(id))
                    }
                    onChangeLayout={(layout: unknown) => {
                      if (typeof layout === "string") void changeLayout(layout);
                      else if (layout == null) void changeLayout("");
                    }}
                    onDropComponent={addComponent}
                    onMoveNode={moveNode}
                    onRemoveNode={removeNode}
                    onCopyNode={copyNode}
                    onDuplicateNode={duplicateNode}
                    onConvertNode={convertNode}
                    onUnlinkNode={unlinkNode}
                    canUnlinkNode={canUnlinkNode}
                    canConvertNode={canConvertNode}
                    onPasteNode={pasteNode}
                    hasClipboard={() => !!nodeClipboardRef.current}
                    onRawChange={setRawSource}
                  />
            </Panel.View>
            <Panel.View id={PROP_SCHEMA_TAB} title={<h2>Component Props</h2>}>
                  {propSchemaFile && (
                  <ComponentPropertiesPanel
                    projectPath={project.path}
                    file={propSchemaFile}
                    flushPendingWrites={flushSave}
                  />
                  )}
            </Panel.View>
            <Panel.View id="layouts" title={<h2>Layouts</h2>}>
                  <LayoutsPanel
                    layouts={scan.layouts}
                    onInsert={(name) => addComponent(name, null)}
                    onDragBegin={() => setManagerView("manager", "navigator")}
                  />
            </Panel.View>
            <Panel.View id="components">
                  <PalettePanel
                    components={scan.components}
                    devUrl={devUrl}
                    onInsert={(name) => addComponent(name, null)}
                    onDragBegin={() => setManagerView("manager", "navigator")}
                    createFrom={createFrom}
                    createRequest={createRequest}
                    onCreateComponent={createComponentFromSelection}
                    onCreateBlankComponent={createBlankComponent}
                    onDeleteComponent={deleteComponent}
                    onUsage={componentUsage}
                    pageInstances={pageInstancesOf}
                    onSelectInstance={(id) => {
                      setManagerView("manager", "navigator");
                      setSelectedId(id);
                    }}
                    onOpenUsage={(entry) => {
                      // A page is opened as a page; a component or layout is drilled
                      // into, the same as opening one from the canvas.
                      const page = scan.pages.find(
                        (p) => p.path === entry.path,
                      );
                      if (page) {
                        void selectPage(page);
                        return;
                      }
                      const base =
                        entry.rel?.split("/").pop() ??
                        entry.path.split("/").pop() ??
                        "";
                      const name = base.replace(/\.astro$/, "");
                      void openComponent(name, undefined, 0, entry.path);
                    }}
                  />
            </Panel.View>
            <Panel.View id="cms">
                  <CmsPanel
                    project={project}
                    selectedRel={cmsRel}
                    selectedContent={contentName}
                    onSelectContent={(name) => {
                      setContentName(name);
                      if (name) {
                        setCmsRel(null);
                        setCmsSettings(false);
                      }
                    }}
                    currentFile={openFileSrcRel}
                    refreshKey={cmsTick}
                    onSelect={(r) => {
                      setCmsRel(r);
                      setCmsSettings(false);
                      if (r) setContentName(null);
                      // Closing a collection leaves nothing selected anywhere, so
                      // the right-hand panels show their empty state rather than
                      // the node that happened to be picked before.
                      if (!r) setSelectedId(null);
                    }}
                    onOpenSettings={(r) => {
                      setCmsRel(r);
                      setCmsSettings(true);
                    }}
                    showToast={showToast}
                  />
            </Panel.View>
            <Panel.View id="variables">
                  <VariablesPanel
                    project={project}
                    selected={varsGroup}
                    onSelect={setVarsGroup}
                  />
            </Panel.View>
            <Panel.View id="templates" title={<h2>Templates</h2>}>
                  <div className="panel__body__view">
                    <p style={{ color: "var(--color-text-tertiary)" }}>
                      Templates are coming soon.
                    </p>
                  </div>
            </Panel.View>
            <Panel.View id="framework">
                  <FrameworkPanel project={project} showToast={showToast} />
            </Panel.View>
            <Panel.View id="history" title={<h2>History</h2>}>
                  <HistoryPanel
                    project={project}
                    gitInfo={gitInfo}
                    previewRef={previewRef}
                    onRefreshGit={refreshGit}
                    showToast={showToast}
                    onOpenFile={(f) => {
                      // A page opens in the editor. Anything else has no canvas to
                      // show it on, so the row says where it is and does nothing —
                      // better than opening an empty editor onto a stylesheet.
                      const page = scan.pages.find((p) =>
                        p.path.endsWith(f.path),
                      );
                      if (page) selectPage(page);
                      else
                        showToast(
                          `${f.path} isn’t a page — nothing to open on the canvas.`,
                          "info",
                        );
                    }}
                    onPreviewCommit={previewCommit}
                    onExitPreview={exitCommitPreview}
                    onRestoreFile={async (commit, file) => {
                      if (
                        !(await confirmDialog({
                          title: `Put ${file.label} back?`,
                          body: `It goes back to how it was in “${commit.subject}”, and lands as an unsaved change — so you can look at it and undo it like any other edit.`,
                          confirmLabel: "Put it back",
                        }))
                      ) {
                        return;
                      }
                      try {
                        const r = await ipc.git.restoreFile({
                          projectPath: project.path,
                          ref: commit.hash,
                          path: file.path,
                        });
                        if (!r.ok) throw new Error(r.error.message);
                        const restored = isRecord(r.value) ? r.value : null;
                        if (restored?.missing === true) {
                          showToast(
                            typeof restored.message === "string"
                              ? restored.message
                              : "Could not restore that file",
                            "error",
                          );
                          return;
                        }
                        await refreshGit();
                        await reloadFromDisk();
                        showToast(
                          `${file.label} is back to how it was`,
                          "success",
                        );
                      } catch (err) {
                        showToast(cleanError(err), "error");
                      }
                    }}
                    onRestoreProject={async (commit) => {
                      if (
                        !(await confirmDialog({
                          title: `Take everything back to “${commit.subject}”?`,
                          body:
                            "Anything you haven’t saved is put aside first, so nothing is lost. Your saved " +
                            "history stays exactly as it is — this lands as a set of unsaved changes you can " +
                            "look over, keep, or undo.",
                          confirmLabel: "Take it back",
                        }))
                      ) {
                        return;
                      }
                      setBusy("Going back…");
                      try {
                        const r = await ipc.git.restoreProject({
                          projectPath: project.path,
                          ref: commit.hash,
                        });
                        if (!r.ok) throw new Error(r.error.message);
                        const restored = isRecord(r.value) ? r.value : null;
                        await refreshGit();
                        await reloadFromDisk();
                        showToast(
                          restored?.parked
                            ? "The project is back — your unsaved work is waiting on this branch"
                            : "The project is back to how it was",
                          "success",
                        );
                      } catch (err) {
                        showToast(cleanError(err), "error");
                      } finally {
                        setBusy(null);
                      }
                    }}
                    onSwitchBranch={async (b) => {
                      // Same as the chip: try it, and only ask when git cannot
                      // carry the work across. The modal below owns the choice.
                      try {
                        await flushSave();
                        const r = await ipc.git.checkout({
                          projectPath: project.path,
                          branch: b,
                        });
                        if (!r.ok) throw new Error(r.error.message);
                        if (r.value?.blocked) {
                          setBranchSwitch({
                            from: gitInfo?.branch || "this branch",
                            branch: b,
                            files: r.value.files || [],
                          });
                          return;
                        }
                        await refreshGit();
                        await reloadFromDisk();
                        showToast(
                          r.value?.restored
                            ? `Picked your changes back up on ${b}`
                            : `Switched to ${b}`,
                          "success",
                        );
                      } catch (err) {
                        showToast(cleanError(err), "error");
                      }
                    }}
                    onMergeBranch={(b) =>
                      mergeBranchAction({
                        projectPath: project.path,
                        branch: b,
                        into: gitInfo?.branch || "",
                        trunk: gitInfo?.trunk,
                        run: (fn) =>
                          fn()
                            .then(async () => {
                              await refreshGit();
                              await reloadFromDisk();
                            })
                            .catch((err) =>
                              showToast(cleanError(err), "error"),
                            ),
                        showToast,
                        onConflict: (r) => {
                          const wire = asWireConflict(r);
                          if (wire) setMergeConflict(wire);
                        },
                      })
                    }
                    onDeleteBranch={(b) =>
                      deleteBranchAction({
                        projectPath: project.path,
                        branch: b,
                        parked: (gitInfo?.parked || []).includes(b),
                        run: (fn) =>
                          fn()
                            .then(refreshGit)
                            .catch((err) =>
                              showToast(cleanError(err), "error"),
                            ),
                        showToast,
                      })
                    }
                  />
            </Panel.View>
            <Panel.View id="assets">
                  <AssetsPanel
                    project={project}
                    showToast={showToast}
                    onOpenFile={openAssetFile}
                    pick={assetPick}
                    onPickCancel={endAssetPick}
                    onRecordUndo={pushCommand}
                  />
            </Panel.View>
          </Panel>

          <div className="preview" data-tour="canvas">
            <PreviewPane
              spacingHover={spacingHover}
              devUrl={devUrl}
              devStatus={devStatus}
              devLog={devLog}
              devDiag={devDiag}
              route={pageUrlPath}
              refreshKey={refreshKey}
              crumbs={crumbs}
              onCrumb={(id) => setSelectedId(id || null)}
              onRefresh={() => setRefreshKey((k) => k + 1)}
              onRestart={() => startPreview(project.path)}
              pathScope={editedRel ? `${editedRel}|` : ""}
              selPath={pathFor(selectedId)}
              navHoverPath={pathFor(hoverNodeId)}
              overlayInfo={overlayInfo}
              focusPath={focusPath}
              focusOcc={focusOcc}
              focusWhole={focusWhole}
              device={device}
              onDevice={setDevice}
              breakpoints={breakpoints}
              onBreakpointsChange={updateBreakpoints}
              onBreakpointSetBase={handleBreakpointSetBase}
              onBreakpointPause={handleBreakpointPause}
              onBreakpointDelete={handleBreakpointDelete}
              onSelectPath={(p, info) => {
                // What the click MEANT — see canvasClick.js. The canvas answers
                // with a path or with null, and null has two causes that want
                // opposite things: a click the open file doesn't own, and a click
                // on something inside it the canvas couldn't name.
                const reveal = (node: Node | null | undefined) => {
                  if (!node) return;
                  setSelectedId(node.id);
                  // Selecting from the canvas jumps to the node in the tree.
                  setManagerView("manager", "navigator");
                  setRevealTick((t) => t + 1);
                };
                const { kind } = canvasClickAction({
                  path: p,
                  outside: !!info?.outside,
                  focusPath,
                  scope: editedRel ? `${editedRel}|` : "",
                });
                if (kind === "nothing") return;
                if (kind === "close") {
                  closeComponent();
                  return;
                }
                if (kind === "layout") {
                  reveal(model && findNodeById(model.nodes, "layout"));
                  return;
                }
                if (p && model) reveal(nodeAtPath(model.nodes, trailOf(p)));
              }}
              onSelectedClasses={receiveClasses}
              onRenderedPaths={(paths: unknown) => {
                if (paths == null) {
                  setRenderedPaths(null);
                  return;
                }
                if (paths instanceof Set) {
                  const next = new Set<string>();
                  for (const p of paths) if (typeof p === "string") next.add(p);
                  setRenderedPaths(next);
                  return;
                }
                if (Array.isArray(paths)) {
                  setRenderedPaths(
                    paths.filter((p): p is string => typeof p === "string"),
                  );
                }
              }}
              onNodeStates={(states: unknown) => {
                if (states == null || !isRecord(states)) {
                  setNodeStates(null);
                  return;
                }
                setNodeStates(states);
              }}
              onNodeClasses={(classes: unknown) => {
                if (classes == null || !isRecord(classes)) {
                  setNodeClasses(null);
                  return;
                }
                const next: Record<string, string[] | undefined> = {};
                for (const [k, v] of Object.entries(classes)) {
                  if (Array.isArray(v) && v.every((x) => typeof x === "string"))
                    next[k] = v;
                  else if (v == null) next[k] = undefined;
                }
                setNodeClasses(next);
              }}
              onOpenPath={(p, occ) => {
                // Double-clicking a component on the canvas drills into it. With no
                // path the click landed on chrome the layout renders itself (nav,
                // footer) — that markup belongs to the layout, so open the layout,
                // matching what a single click there selects.
                if (!p) {
                  if (layoutNode)
                    if (layoutNode.name)
                      openComponent(layoutNode.name, pathFor("layout"));
                  return;
                }
                const n = model && nodeAtPath(model.nodes, trailOf(p));
                if (!n) return;
                // astro:assets components have no file behind them to open.
                if (n.kind === "component" && !n.astroAsset) {
                  if (n.name) openComponent(n.name, p, occ ?? undefined);
                  return;
                }
                // Nothing to drill into. But a double-click on a paragraph asks
                // to edit its words — that's what the gesture means everywhere
                // else — so it goes where the words are: Settings, caret in
                // Content. Only where that field exists; on a wrapper full of
                // elements the double-click has nothing to offer and does
                // nothing, rather than opening a panel to say so.
                if (holdsInlineText(n)) {
                  usePanelStore.getState().setView("inspector", "settings");
                  setContentFocus((t) => t + 1);
                }
              }}
            />

            {/* The CMS edits content, not layout — it covers the canvas rather
              than replacing it, so the preview keeps its loaded page. */}
            {varsGroup && leftTab === "variables" && (
              <VariablesView
                project={project}
                selected={varsGroup}
                hidden={leftTab !== "variables"}
                showToast={showToast}
                onRecordUndo={pushCommand}
                onClose={() => setVarsGroup(null)}
              />
            )}

            {contentName && (
              <ContentView
                project={project}
                name={contentName}
                hidden={leftTab !== "cms"}
                showToast={showToast}
                onSaved={() => setCmsTick((t) => t + 1)}
                onClose={() => setContentName(null)}
              />
            )}

            {cmsRel && (
              <CmsView
                project={project}
                rel={cmsRel}
                hidden={leftTab !== "cms"}
                settings={cmsSettings}
                showToast={showToast}
                onRecordUndo={pushCommand}
                onSaved={() => setCmsTick((t) => t + 1)}
                onCloseSettings={() => setCmsSettings(false)}
                onDeleted={() => {
                  setCmsRel(null);
                  setCmsSettings(false);
                }}
                onClose={() => setCmsRel(null)}
              />
            )}
          </div>

          {inPreview && previewSrc && (
            <div className="preview-mode">
              <iframe
                ref={previewIframeRef}
                src={previewSrc}
                title="Site preview (interactive)"
              />
            </div>
          )}

          {/* An old version covers the canvas rather than replacing what it
            points at. The editing canvas draws outlines from the model, and
            the model is read from the files on disk — which are the CURRENT
            ones. Pointed at an old server it would draw this version's boxes
            over that version's page: every outline in the wrong place, and
            every click editing a file that isn't what's on screen. An overlay
            cannot do that, because there is nothing to click. */}
          {oldVersionUrl && previewInfo && (
            <div className="preview-mode old-version">
              <div className="preview-banner">
                <span className="preview-banner-text">
                  You’re looking at{" "}
                  <strong>{String(previewInfo.subject ?? "")}</strong> — how the
                  site was {relativeTime(String(previewInfo.when ?? ""))}. This
                  is a look, not a place to work.
                </span>
                <button
                  className="preview-banner-exit"
                  onClick={exitCommitPreview}
                >
                  Back to now
                </button>
              </div>
              <iframe
                src={oldVersionUrl}
                title="An earlier version of the site"
              />
            </div>
          )}

          <div className="inspector-slot">
          <Panel
            name="inspector"
            available={!!(pageState?.editable && !previewRef)}
          >
              <Panel.Rail
                groups={inspectorRailGroups(selectsComponentOrLayout)}
              />
              <Panel.View id="style" title={<h2>Style</h2>} data-tour="inspector-pane">
                <StylePanel
                  data-tour="style-panel"
                  project={project}
                  model={asHostModel(model)}
                  node={selectedNode}
                  device={device}
                  breakpoints={breakpoints}
                  onWriteStyleNode={(nodeId, css, immediate) => {
                    // Editing a component: a <style> block of the PAGE is not in
                    // the model this writes into, and mutating nothing would look
                    // like a save. Report it instead — the panel holds the edit
                    // and writes it when the component closes.
                    const model = pageStateRef.current.pageState?.model;
                    if (!model || !findNodeById(model.nodes, nodeId))
                      return false;
                    setNodeText(
                      nodeId,
                      css,
                      undefined,
                      immediate || "live",
                    );
                    return true;
                  }}
                  onSelectNode={setSelectedId}
                  onRecordUndo={pushCommand}
                  onAddClass={(name) => {
                    if (selectedId) addClassToNode(selectedId, name);
                  }}
                  onSpacingHover={setSpacingHover}
                  pathOf={pathFor}
                  renderedClasses={selectedClasses}
                  projectClasses={projectClasses}
                  historyTick={historyTick}
                  openFilePath={
                    editStack[editStack.length - 1]?.path ||
                    currentPage?.path ||
                    null
                  }
                />
              </Panel.View>
              <Panel.View id="settings">
                <PropsPanel
                    node={asPropsNode(selectedNode)}
                    focusClass={classFocus}
                    focusContent={contentFocus}
                    mode={selectsComponentOrLayout ? 'settings' : 'all'}
                    nestedTrail={nestedTrail}
                    onOpenNestedSchema={openNestedSchema}
                    isLayout={selectedId === "layout"}
                    layouts={scan.layouts}
                    currentLayoutName={currentLayoutName}
                    onChangeLayout={(layout: unknown) => {
                      if (typeof layout === "string")
                        void changeLayout(layout);
                      else if (layout == null) void changeLayout("");
                    }}
                    schema={selectedSchema}
                    slotOptions={slotOptions ?? undefined}
                    // Whether this component takes default slot content — the same
                    // test used to decide what an insert or paste can go inside.
                    takesSlotText={
                      selectedNode?.kind === "component" &&
                      (
                        insertables.find(
                          (c) => c.name === selectedNode.name,
                        )?.slots || []
                      ).includes("default")
                    }
                    loopContext={asBindCtx(loopContext)}
                    bindContext={asBindCtx(bindContext)}
                    linkContext={linkContext}
                    projectClasses={projectClasses}
                    allowAttrs={
                      selectedNode?.kind === "element" ||
                      // A dynamic tag renders a real element, so it takes attributes
                      // even though it has no component file behind it.
                      !!selectedNode?.dynamicTag ||
                      (selectedNode?.kind === "component" &&
                        !!insertables.find(
                          (c) => c.name === selectedNode.name,
                        )?.hasRest)
                    }
                    comment={
                      model && selectedId
                        ? noteText(commentAbove(model, selectedId)?.value)
                        : undefined
                    }
                    onSetComment={(text) => {
                      if (selectedId) setComment(selectedId, text);
                    }}
                    onSetProp={(propName, value, immediate) => {
                      if (selectedId)
                        setProp(selectedId, propName, value, immediate);
                    }}
                    onSetProps={(nodeId, patch) =>
                      setProps(nodeId, patch)
                    }
                    onSetAssetProp={(nodeId, propName, picked) =>
                      setAssetProp(nodeId, propName, picked)
                    }
                    onRenameProp={(oldName, newName) => {
                      if (selectedId)
                        renameProp(selectedId, oldName, newName);
                    }}
                    // A capital is a component name; anything else is a tag. The
                    // component path answers whether the name resolves, so the
                    // field can put the old value back when it doesn't.
                    onChangeTag={async (tag) => {
                      if (!selectedId) return false;
                      if (/^[A-Z]/.test(tag))
                        return changeNodeKind(selectedId, tag);
                      await changeElementTag(selectedId, tag);
                      return true;
                    }}
                    tagOptions={tagOptions}
                    onSetText={(value, renames) => {
                      if (selectedId === "frontmatter")
                        setFrontmatter(value);
                      else if (selectedId)
                        setNodeText(selectedId, value, renames);
                    }}
                    onSetContent={(value) => {
                      if (selectedId) setNodeContent(selectedId, value);
                    }}
                    onSetInline={(kids) => {
                      if (!selectedId) return;
                      const asNodes: Node[] = [];
                      for (const k of kids) {
                        const node = asPageNode(k);
                        if (node) asNodes.push(node);
                      }
                      setNodeInline(selectedId, asNodes);
                    }}
                    onOpenCode={openCodeDock}
                    onSetFrontmatter={setExtraFrontmatter}
                    frontmatterSource={frontmatterCode}
                    onOpenSymbol={openSymbolFile}
                    onToggleElse={(want) => {
                      if (selectedId) toggleElseBranch(selectedId, want);
                    }}
                    projectPath={project.path}
                    filePath={
                      editStack[editStack.length - 1]?.path ||
                      currentPage?.path ||
                      undefined
                    }
                  />
              </Panel.View>
              {selectsComponentOrLayout && (
                <Panel.View id="props">
                  <PropsPanel
                    node={asPropsNode(selectedNode)}
                    focusClass={classFocus}
                    focusContent={contentFocus}
                    mode="props"
                    isLayout={selectedId === "layout"}
                    layouts={scan.layouts}
                    currentLayoutName={currentLayoutName}
                    onChangeLayout={(layout: unknown) => {
                      if (typeof layout === "string")
                        void changeLayout(layout);
                      else if (layout == null) void changeLayout("");
                    }}
                    schema={selectedSchema}
                    slotOptions={slotOptions ?? undefined}
                    takesSlotText={
                      selectedNode?.kind === "component" &&
                      (
                        insertables.find(
                          (c) => c.name === selectedNode.name,
                        )?.slots || []
                      ).includes("default")
                    }
                    loopContext={asBindCtx(loopContext)}
                    bindContext={asBindCtx(bindContext)}
                    linkContext={linkContext}
                    projectClasses={projectClasses}
                    allowAttrs={
                      selectedNode?.kind === "element" ||
                      !!selectedNode?.dynamicTag ||
                      (selectedNode?.kind === "component" &&
                        !!insertables.find(
                          (c) => c.name === selectedNode.name,
                        )?.hasRest)
                    }
                    comment={
                      model && selectedId
                        ? noteText(commentAbove(model, selectedId)?.value)
                        : undefined
                    }
                    onSetComment={(text) => {
                      if (selectedId) setComment(selectedId, text);
                    }}
                    onSetProp={(propName, value, immediate) => {
                      if (selectedId)
                        setProp(selectedId, propName, value, immediate);
                    }}
                    onSetProps={(nodeId, patch) => setProps(nodeId, patch)}
                    onSetAssetProp={(nodeId, propName, picked) =>
                      setAssetProp(nodeId, propName, picked)
                    }
                    onRenameProp={(oldName, newName) => {
                      if (selectedId)
                        renameProp(selectedId, oldName, newName);
                    }}
                    onChangeTag={async (tag) => {
                      if (!selectedId) return false;
                      if (/^[A-Z]/.test(tag))
                        return changeNodeKind(selectedId, tag);
                      await changeElementTag(selectedId, tag);
                      return true;
                    }}
                    tagOptions={tagOptions}
                    onSetText={(value, renames) => {
                      if (selectedId === "frontmatter")
                        setFrontmatter(value);
                      else if (selectedId)
                        setNodeText(selectedId, value, renames);
                    }}
                    onSetContent={(value) => {
                      if (selectedId) setNodeContent(selectedId, value);
                    }}
                    onSetInline={(kids) => {
                      if (!selectedId) return;
                      const asNodes: Node[] = [];
                      for (const k of kids) {
                        const node = asPageNode(k);
                        if (node) asNodes.push(node);
                      }
                      setNodeInline(selectedId, asNodes);
                    }}
                    onOpenCode={openCodeDock}
                    onSetFrontmatter={setExtraFrontmatter}
                    frontmatterSource={frontmatterCode}
                    onOpenSymbol={openSymbolFile}
                    onToggleElse={(want) => {
                      if (selectedId) toggleElseBranch(selectedId, want);
                    }}
                    projectPath={project.path}
                    filePath={
                      editStack[editStack.length - 1]?.path ||
                      currentPage?.path ||
                      undefined
                    }
                  />
                </Panel.View>
              )}
          </Panel>
          {animOpen ? (
            <div className="inspector-anim-overlay" role="region" aria-label="Animations">
              <AnimationsInspector s={anim} />
            </div>
          ) : null}
          </div>
        </div>

        {/* Below `.main`, so it spans the full window rather than being boxed in
          by the panels. Always mounted but inert until opened: terminal spawns
          no shell until then; both docks hide rather than unmount so state
          (scrollback / editors) survives toggles. Mutually exclusive. */}
        <AnimationsTimeline
          open={animOpen}
          s={anim}
          onClose={() => setAnimOpen(false)}
        />
        <TerminalDock
          projectPath={project.path}
          open={termOpen}
          onClose={() => setTermOpen(false)}
          height={dockHeight}
          onHeightChange={setSharedDockHeight}
        />
        <CodeDock
          open={codeOpen}
          fullscreen={codeFullscreen}
          onToggleFullscreen={() => setCodeFullscreen((f) => !f)}
          onClose={() => setCodeOpen(false)}
          height={dockHeight}
          onHeightChange={setSharedDockHeight}
          source={pageState?.source}
          format={pageState?.model?.format}
          canvasSeq={canvasSeq}
          onApplySource={(src) => {
            setRawSource(src);
          }}
          editTarget={editTargetChrome({
            kind: currentPage?.kind || "",
            name: currentPage?.name || "",
            path: currentPage?.path,
            projectPath: project?.path,
          })}
          onImportClick={openImportFile}
        />

        {isFileWin && codeWinValue !== null && (
          <CodeWindow
            title={codeWin.title}
            language={codeWin.language}
            value={codeWinValue}
            editorKey={`file:${codeWin.rel}`}
            revealLine={codeWin.revealLine}
            onChange={isStagedWin ? setCodeWinBuffer : setAssetFileText}
            onSave={isStagedWin ? commitCodeWin : undefined}
            isDirty={isStagedWin ? codeWinBuffer !== null : undefined}
            onClose={() => { setCodeWin(null); setCodeWinBuffer(null); }}
          />
        )}

        {insertOpen && (
          <InsertSearch
            components={insertables}
            allowSlot={currentPage?.kind === "component"}
            onInsert={insertItem}
            onClose={() => setInsertOpen(false)}
          />
        )}

        {shortcutsOpen && (
          <ShortcutsPanel onClose={() => setShortcutsOpen(false)} />
        )}

        {toursOpen && compassButtonRef.current && (() => {
          const rect = compassButtonRef.current!.getBoundingClientRect();
          return (
            <ToursMenu
              style={{ top: rect.bottom + 4, left: rect.left }}
              completedIds={completedTourIds}
              onStart={startTour}
              onReset={() => {
                tourStoreRef.current.resetAll();
                setCompletedTourIds(new Set());
              }}
            />
          );
        })()}

        {tourResolved && (
            <CoachMark
              step={tourResolved.step}
              stepIndex={tourResolved.stepIndex}
              totalSteps={tourResolved.totalSteps}
              reference={tourResolved.element}
              ringReference={tourResolved.ringElement}
              {...(tourResolved.hint && { fallback: tourResolved.hint })}
              onPrev={handleTourPrev}
              onNext={handleTourNext}
              onDismiss={dismissTour}
            />
          )}

        {busy && <BusyOverlay message={busy} />}
        {toast && <Toast toast={toast} />}
        <ConfirmHost />
        {mergeConflict && (
          <MergeConflictModal
            conflict={mergeConflict}
            onCancel={() => setMergeConflict(null)}
            onResolve={async (choices) => {
              try {
                const resolveResult = await ipc.git.resolveMerge({
                  projectPath: project.path,
                  branch: mergeConflict.branch,
                  choices: asResolveMergeChoices(choices),
                });
                if (!resolveResult.ok)
                  throw new Error(resolveResult.error.message);
                const r = resolveResult.value;
                if (mergeConflict.deleteAfter) {
                  await tidyUp({
                    projectPath: project.path,
                    branch: mergeConflict.branch,
                    into: r.into || "",
                    changed: true,
                    showToast,
                  });
                } else {
                  showToast(
                    `Merged ${mergeConflict.branch} into ${r.into}`,
                    "success",
                  );
                }
                setMergeConflict(null);
                await refreshGit();
                await reloadFromDisk();
              } catch (err) {
                showToast(cleanError(err), "error");
              }
            }}
          />
        )}
        {branchSwitch && (
          <SwitchBranchModal
            from={branchSwitch.from}
            to={branchSwitch.branch}
            files={branchSwitch.files}
            busy={branchSwitchBusy}
            onCancel={() => {
              if (!branchSwitchBusy) setBranchSwitch(null);
            }}
            onLeaveHere={async () => {
              // Park on the branch being left so the work comes back when that
              // branch is opened again — never carried onto the destination.
              const from = branchSwitch.from;
              const to = branchSwitch.branch;
              setBranchSwitchBusy("Switching…");
              try {
                await flushSave();
                const r = await leaveChangesAndSwitch(project.path, to);
                setBranchSwitch(null);
                await refreshGit();
                await reloadFromDisk();
                if (r?.error) showToast(r.error, "error");
                else if (r?.restored)
                  showToast(`Picked your changes back up on ${to}`, "success");
                else
                  showToast(
                    `On ${to} — your changes are waiting on ${from}`,
                    "success",
                  );
              } catch (err) {
                showToast(cleanError(err), "error");
              } finally {
                setBranchSwitchBusy(null);
              }
            }}
            onCommitFirst={async (message) => {
              const from = branchSwitch.from;
              const to = branchSwitch.branch;
              setBranchSwitchBusy("Committing…");
              try {
                await flushSave();
                await commitThenSwitch(project.path, to, message);
                setBranchSwitch(null);
                await refreshGit();
                await reloadFromDisk();
                showToast(`Committed to ${from}, now on ${to}`, "success");
              } catch (err) {
                showToast(cleanError(err), "error");
              } finally {
                setBranchSwitchBusy(null);
              }
            }}
          />
        )}
      </div>
    </AppModeContext.Provider>
  );
}

function BusyOverlay({ message }: { message: string }) {
  return (
    <div className="busy-overlay">
      <div className="spinner" />
      <div>{message}</div>
    </div>
  );
}

function Toast({ toast }: { toast: PageToast }) {
  return <div className={`toast ${toast.kind}`}>{toast.msg}</div>;
}
