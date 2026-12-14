// Asking the rendered page what it actually is.
//
// The style panel's own matcher walks the app's source tree, which cannot see
// past a component's edge — `.section > *` misses an element whose `.section`
// parent is what a component renders, and a class added by a script or by
// `class:list` at runtime doesn't exist there at all. The canvas iframe has
// the real DOM, with ATTR.path mapping each rendered element back to its
// node, so the answers can come from Chromium's own selector engine instead.
//
// PreviewPane registers its frame here; the style panel's host adapter asks
// through `queryCanvas`. Everything degrades to the source matcher when the
// preview isn't up (no dev server, an errored page, a frame still loading).

/** What the page said about one element: what it renders as. */
import { ATTR, MSG } from '../../../shared/canvasProtocol.ts';;
import {
  parseLayerPreviewReport,
  type LayerPreviewMode,
  type LayerPreviewPlan,
  type LayerPreviewReport,
} from '../../../shared/layerPreview.ts';
export interface CanvasIdentity {
  tag: string;
  id?: string | null;
  classes: string[];
  attributes: Record<string, string>;
}

export interface CanvasQueryResult {
  identity: CanvasIdentity | null;
  matched: Record<string, boolean | null>;
  computed: Record<string, string | null>;
  computedProps: Record<string, string | null>;
}

interface PendingEntry {
  resolve: (value: CanvasQueryResult | null) => void;
  timer: ReturnType<typeof setTimeout>;
  message: Record<string, unknown>;
  held: boolean;
}

interface CanvasReply {
  id: number;
  found?: boolean;
  ready?: boolean;
  identity?: CanvasIdentity | null;
  matched?: Record<string, boolean | null>;
  computed?: Record<string, string | null>;
  computedProps?: Record<string, string | null>;
  /** Present when the question was `documentProperty`, including when no node was selected. */
  documentValue?: string | null;
}

interface DocumentEntry {
  resolve: (value: string | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Only `postMessage` is used — tests may pass a stub with just that method. */
export type CanvasFrame = Pick<Window, 'postMessage'>;

let frame: CanvasFrame | null = null; // the design canvas's contentWindow
let nextId = 1;
const pending = new Map<number, PendingEntry>();
const documentPending = new Map<number, DocumentEntry>();

// How long to wait for the frame. Long enough for a busy page, short enough
// that a dead frame doesn't stall the panel behind it.
const TIMEOUT_MS = 1500;

const send = (entry: PendingEntry): boolean => {
  try {
    frame?.postMessage(entry.message, '*');
    return true;
  } catch {
    return false;
  }
};

export function setCanvasFrame(win: CanvasFrame | null | undefined): void {
  if (frame === win) return;
  frame = win || null;
  // A new document can't answer questions the old one was asked.
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.resolve(null);
  }
  pending.clear();
  for (const [, entry] of documentPending) {
    clearTimeout(entry.timer);
    entry.resolve(null);
  }
  documentPending.clear();
}

export function hasCanvas(): boolean {
  return !!frame;
}

/** Say something to the canvas that needs no answer. */
export function tellCanvas(message: Record<string, unknown>): boolean {
  try {
    frame?.postMessage(message, '*');
    return !!frame;
  } catch {
    return false;
  }
}

// The last generated framework CSS. Held here so a canvas that was not yet
// listening (or that just reloaded) can be given it again without the panel
// having to know when the frame is ready.
let frameworkPreviewCss: string | null = null;

export function tellFrameworkPreview(css: string): boolean {
  frameworkPreviewCss = css;
  return tellCanvas({ type: MSG.frameworkPreview, css });
}

let layerPreview: { plan: LayerPreviewPlan; mode: LayerPreviewMode } | null = null;
const layerPreviewListeners = new Set<(report: LayerPreviewReport) => void>();

function sendLayerPreview(): boolean {
  return tellCanvas({ type: MSG.layerPreview, plan: layerPreview?.plan ?? null, mode: layerPreview?.mode ?? 'before' });
}

export function tellLayerPreview(state: { plan: LayerPreviewPlan; mode: LayerPreviewMode } | null): boolean {
  layerPreview = state;
  return sendLayerPreview();
}

export function onLayerPreviewReport(listener: (report: LayerPreviewReport) => void): () => void {
  layerPreviewListeners.add(listener);
  return () => {
    layerPreviewListeners.delete(listener);
  };
}

export function receiveLayerPreviewReport(data: unknown): void {
  const report = parseLayerPreviewReport(data);
  if (report) for (const listener of layerPreviewListeners) listener(report);
}

/** One canvas preview of a property. `null` drops it. Does not write a stylesheet. */
export function tellStylePreview(patch: { path: string; prop: string; value: string } | null): boolean {
  if (!patch) return tellCanvas({ type: MSG.stylePreview, path: '', prop: '', value: '' });
  return tellCanvas({ type: MSG.stylePreview, path: patch.path, prop: patch.prop, value: patch.value });
}

// Ask the page for one computed custom property on the document. The answer
// does not need a selected node: `found` may be false and the value still counts.
// Resolves null when the canvas can't answer. An empty string is an answer.
export function queryDocumentProperty(name: string): Promise<string | null> {
  if (!frame || name === '') return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      documentPending.delete(id);
      resolve(null);
    }, TIMEOUT_MS);
    documentPending.set(id, { resolve, timer });
    try {
      frame?.postMessage({ type: MSG.query, id, documentProperty: name }, '*');
    } catch {
      clearTimeout(timer);
      documentPending.delete(id);
      resolve(null);
    }
  });
}

// Ask the page about one node: what it renders as, which of `selectors` target
// it, what `compute` values resolve to on it, and its computed style for `props`.
// Resolves null when the canvas can't answer — the caller then falls back rather
// than treating silence as "no".
export function queryCanvas(
  path: string,
  selectors: string[] = [],
  compute: string[] = [],
  props: string[] = []
): Promise<CanvasQueryResult | null> {
  if (!frame || typeof path !== 'string') return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve(null);
    }, TIMEOUT_MS);
    const entry = {
      resolve,
      timer,
      message: { type: MSG.query, id, path, selectors, compute, props },
      held: false,
    };
    pending.set(id, entry);
    if (!send(entry)) {
      clearTimeout(timer);
      pending.delete(id);
      resolve(null);
    }
  });
}

// The page finished mapping its markers — it can answer properly now. Re-send
// everything still outstanding: the questions held below because the page
// wasn't ready, and any that were in flight when a reload swallowed them. A
// re-send carries the original id, so a duplicate answer to one already
// resolved finds no pending entry and is ignored.
export function noteCanvasReady(): void {
  for (const entry of pending.values()) send(entry);
  if (frameworkPreviewCss != null) tellCanvas({ type: MSG.frameworkPreview, css: frameworkPreviewCss });
  if (layerPreview) sendLayerPreview();
}

// PreviewPane hands replies over; it already owns the message listener and
// knows which frame they came from.
export function receiveCanvasReply(data: CanvasReply | null | undefined): void {
  const documentEntry = data ? documentPending.get(data.id) : undefined;
  if (documentEntry && data) {
    clearTimeout(documentEntry.timer);
    documentPending.delete(data.id);
    documentEntry.resolve(typeof data.documentValue === 'string' ? data.documentValue : null);
    return;
  }
  const entry = data ? pending.get(data.id) : undefined;
  if (!entry || !data) return;
  // "I don't have that element" from a page that hasn't walked its markers yet
  // means "not yet", and taking it at face value hands the panel a null it then
  // only corrects on its next 1.5s poll. Hold the question instead — the page
  // announces when it's ready and noteCanvasReady re-sends it. Held once, so a
  // page that never gets there falls back on the timeout as before.
  if (!data.found && data.ready === false && !entry.held) {
    entry.held = true;
    return;
  }
  clearTimeout(entry.timer);
  pending.delete(data.id);
  entry.resolve(
    data.found
      ? {
          identity: data.identity ?? null,
          matched: data.matched || {},
          computed: data.computed || {},
          computedProps: data.computedProps || {},
        }
      : null
  );
}
