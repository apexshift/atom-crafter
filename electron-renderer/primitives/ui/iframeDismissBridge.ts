// A click inside the canvas (or preview) iframe raises its events in THAT
// document, so the app's outside-click listeners on `document` never hear it
// and every popover left open over the panels stays put. The canvas posts
// atom:click-node / atom:open-node for each click (electron/preload.js), and
// focus moving into an iframe covers frames that don't post. Either way, replay
// the press on the app's own document as a pointerdown + mousedown on <body>,
// the same way atom:keydown is replayed, so every existing outside-press
// listener closes its popover without knowing about iframes.

import { MSG } from '../../../shared/canvasProtocol.ts';
const PRESS_MESSAGES: ReadonlySet<string> = new Set([MSG.clickNode, MSG.openNode]);

export function replayOutsidePress(doc: Document = document): void {
  const target = doc.body;
  if (!target) return;
  for (const type of ['pointerdown', 'mousedown'] as const) {
    const Ctor = type === 'pointerdown' && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
    target.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true }));
  }
}

export function installIframeDismissBridge(win: Window = window): () => void {
  const onMessage = (e: MessageEvent) => {
    const data = e.data;
    const type = data && typeof data === 'object' && 'type' in data ? data.type : undefined;
    if (typeof type === 'string' && PRESS_MESSAGES.has(type)) replayOutsidePress(win.document);
  };
  const onBlur = () => {
    // Focus has not moved yet when blur fires.
    setTimeout(() => {
      if (win.document.activeElement?.tagName === 'IFRAME') replayOutsidePress(win.document);
    }, 0);
  };
  win.addEventListener('message', onMessage);
  win.addEventListener('blur', onBlur);
  return () => {
    win.removeEventListener('message', onMessage);
    win.removeEventListener('blur', onBlur);
  };
}
