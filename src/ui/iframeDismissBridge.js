// A click inside the canvas (or preview) iframe raises its events in THAT
// document, so the app's outside-click listeners on `document` never hear it
// and every popover left open over the panels stays put. The canvas posts
// avb:click-node / avb:open-node for each click (electron/preload.js), and
// focus moving into an iframe covers frames that don't post. Either way, replay
// the press on the app's own document as a pointerdown + mousedown on <body>,
// the same way avb:keydown is replayed, so every existing outside-press
// listener closes its popover without knowing about iframes.

const PRESS_MESSAGES = new Set(['avb:click-node', 'avb:open-node']);

export function replayOutsidePress(doc = document) {
  const target = doc.body;
  if (!target) return;
  for (const type of ['pointerdown', 'mousedown']) {
    const Ctor = type === 'pointerdown' && typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
    target.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true }));
  }
}

export function installIframeDismissBridge(win = window) {
  const onMessage = (e) => {
    if (PRESS_MESSAGES.has(e.data?.type)) replayOutsidePress(win.document);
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
