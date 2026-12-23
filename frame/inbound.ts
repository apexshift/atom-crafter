// Messages from the app, dispatched to the module that answers each one.
import { MSG } from '../shared/canvasProtocol.js';
import { freezeVh } from './frameHeight.js';
import { forgetThinTargets } from './hitTest.js';
import { ensureDesignStyle } from './frameMode.js';
import { answerEditCheck } from './inlineEdit.js';
import { addressFrame, setInteractionOn } from './pageModel.js';
import { paintColumnGuides } from './columnGuidesOverlay.js';
import { paintCanvasHide } from './canvasHideOverlay.js';
import { answerQuery } from './pageQuery.js';
import { answerPageWide, paintOpened, sendRects } from './pageReports.js';
import { scrollPathIntoView } from './scrollIntoView.js';
import { applyCanvasStylePreview } from './stylePreview.js';
import { applyLayerPreview } from './layerPreview.js';

// The shape of a message this frame's parent (the app) sends it. Every field
// is optional and re-checked at the point of use — the parent is another
// frame in the same process, not a hostile one, but the wire is still just
// `postMessage`, so nothing here is trusted further than it's verified.
interface CanvasInboundMessage {
  type?: string;
  id?: number;
  path?: string;
  compute?: unknown[];
  props?: unknown[];
  selectors?: string[];
  paths?: string[];
  scope?: string;
  focus?: string;
  focusOcc?: number;
  occ?: number;
  px?: number;
  prop?: string;
  value?: string;
  editable?: boolean;
  reason?: string;
  on?: boolean;
  settings?: unknown;
  hiddenPaths?: unknown;
  showSiteHidden?: unknown;
  documentProperty?: string;
  requestId?: number;
  face?: string;
  wraps?: unknown;
}

export const listenForApp = () => {
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    if (typeof e.data !== 'object') return;
    if (e.data === null) return;
    const d = e.data as CanvasInboundMessage;
    if (d.type === MSG.stylePreview) {
      applyCanvasStylePreview(
        typeof d.path === 'string' ? d.path : '',
        typeof d.prop === 'string' ? d.prop : '',
        typeof d.value === 'string' ? d.value : '',
      );
      return;
    }
    if (d.type === MSG.layerPreview) {
      const preview: { requestId?: number; face?: string; wraps?: unknown } = {};
      if (typeof d.requestId === 'number') preview.requestId = d.requestId;
      if (typeof d.face === 'string') preview.face = d.face;
      if (d.wraps !== undefined) preview.wraps = d.wraps;
      applyLayerPreview(preview);
      return;
    }
    if (d.type === MSG.columnGuides) {
      paintColumnGuides(document, d.settings);
      return;
    }
    if (d.type === MSG.canvasHide) {
      paintCanvasHide(document, d);
      return;
    }
    if (d.type === MSG.query && typeof d.id === 'number') {
      answerQuery({ ...d, id: d.id });
      return;
    }
    if (d.type === MSG.track && Array.isArray(d.paths)) {
      const question = addressFrame({
        paths: d.paths,
        scope: typeof d.scope === 'string' ? d.scope : '',
        focus: typeof d.focus === 'string' ? d.focus : '',
        focusOcc: typeof d.focusOcc === 'number' ? d.focusOcc : 0,
      });
      ensureDesignStyle();
      forgetThinTargets(); // scope decides what's hit-testable
      paintOpened();
      sendRects();
      answerPageWide(question);
    }
    if (d.type === MSG.checkEditableResult && typeof d.path === 'string') {
      answerEditCheck(d.path, !!d.editable, typeof d.reason === 'string' ? d.reason : undefined);
    }
    if (d.type === MSG.scrollTo && typeof d.path === 'string') {
      scrollPathIntoView(d.path, typeof d.occ === 'number' ? d.occ : 0);
    }
    if (d.type === MSG.setVh && typeof d.px === 'number') {
      freezeVh(d.px);
    }
    if (d.type === MSG.interaction) {
      setInteractionOn(!!d.on);
    }
  });
};
