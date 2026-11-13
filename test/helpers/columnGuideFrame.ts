// The preview-pane tests run in jsdom, which does not load the canvas preload.
// This arms the iframe the way that preload does: designer class, then paint
// the settings message into the frame document.

import { MSG } from '../../shared/canvasProtocol.ts';
import { paintColumnGuides } from '../../electron/canvas/columnGuidesOverlay.ts';

const armed = new WeakSet<Window>();

// The preview's computed `--site-columns`. The canvas tests stub the reply;
// the design iframe's real read is `getPropertyValue` on the document.
let siteColumnsReply = '';

export function setPreviewSiteColumns(value: string): void {
  siteColumnsReply = value;
}

export function armColumnGuideFrame(container: HTMLElement): void {
  for (const iframe of container.querySelectorAll('iframe')) armFrame(iframe.contentWindow);
}

function armFrame(frame: Window | null | undefined): void {
  const doc = frame?.document;
  if (!frame || !doc || armed.has(frame)) return;
  if (!doc.documentElement) {
    doc.open();
    doc.write('<!doctype html><html class="atomcrafter-designer"><head></head><body></body></html>');
    doc.close();
  }
  if (!doc.documentElement) return;
  armed.add(frame);
  doc.documentElement.classList.add('atomcrafter-designer');
  frame.addEventListener('message', (e: MessageEvent) => {
    const data: unknown = e.data;
    if (data == null || typeof data !== 'object' || !('type' in data)) return;
    if (data.type === MSG.query && 'documentProperty' in data && data.documentProperty === '--site-columns' && 'id' in data) {
      frame.parent.dispatchEvent(new MessageEvent('message', {
        data: {
          type: MSG.queryResult,
          id: data.id,
          found: false,
          ready: true,
          documentValue: siteColumnsReply,
        },
        source: frame,
      }));
      return;
    }
    if (data.type !== MSG.columnGuides) return;
    paintColumnGuides(doc, 'settings' in data ? data.settings : null);
  });
}

export function columnBand(grid: HTMLElement | null | undefined): HTMLElement {
  const band = grid?.children[0];
  const view = grid?.ownerDocument.defaultView;
  if (!band || !view || !(band instanceof view.HTMLElement)) throw new Error('column band missing');
  return band;
}
