import { MSG } from '../../../shared/canvasProtocol.ts';
import type { RefObject } from 'react';
import { delay, useDomListener } from '../../framework/index.ts';

// Closing a popup when the user goes somewhere else.
//
// A `mousedown` listener on the document is the usual way, and it misses the
// biggest thing on screen. The canvas is an iframe, and a click inside an
// iframe raises its events in THAT document — the parent hears nothing. So a
// menu opened over the canvas stayed open while you clicked around the page
// behind it, and only closed when you happened to click some part of the app's
// own chrome.
//
// The missing half is focus: clicking into an iframe moves focus to the iframe
// element, which blurs the window that owns the popup. When that happens and
// the newly focused thing is an iframe, the click went into the canvas — or the
// preview, or any other frame — and the popup should close for the same reason
// it would have closed for a click anywhere else.
//
// (Not `window.blur` on its own: that also fires when the user switches to
// another application, and a menu should still be there when they come back.)

/**
 * Close `ref`'s popup on a click outside it, or on a click into any iframe.
 *
 * `active` skips the listeners entirely while the popup is shut, so a closed
 * menu costs nothing.
 */
export default function useDismiss(
  ref: RefObject<Element | null> | null | undefined,
  active: boolean,
  onDismiss: () => void,
): void {
  const onDown = (e: Event) => {
    const el = ref?.current;
    const target = e.target;
    if (el && target instanceof Node && !el.contains(target)) onDismiss();
  };

  const onBlur = () => {
    delay(() => {
      if (document.activeElement?.tagName === 'IFRAME') onDismiss();
    }, 0);
  };

  const onMessage = (e: Event) => {
    const data = e instanceof MessageEvent ? e.data : undefined;
    const t = data && typeof data === 'object' && 'type' in data ? data.type : undefined;
    if (typeof t === 'string' && (t === MSG.clickNode || t === MSG.openNode)) onDismiss();
  };

  useDomListener(() => (active ? document : null), 'mousedown', onDown, { deps: [active] });
  useDomListener(() => (active ? window : null), 'blur', onBlur, { deps: [active] });
  useDomListener(() => (active ? window : null), 'message', onMessage, { deps: [active] });
}
