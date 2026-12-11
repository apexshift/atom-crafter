import { useState, type RefObject } from 'react';
import { useObserver } from '../../framework/index.ts';

const OPEN_POPUP_NOT_TOOLTIP = '[role="menu"],[role="dialog"],[role="listbox"]';

/**
 * `host` is the element whose own subtree also counts — the menus that render
 * inline in a control rather than portaling to <body>.
 *
 * Watched in two places for the same reason they render in two places, and each
 * as narrowly as it can be: <body> at its top level only, since a portal is a
 * direct child of it, and the host in full, since an inline menu appears deep
 * inside a control. Watching all of <body>'s subtree would mean a callback on
 * every render anywhere in the app.
 */
export default function usePopupOpen(host?: RefObject<Element | null> | null): boolean {
  const isOpen = () => !!document.querySelector(OPEN_POPUP_NOT_TOOLTIP);
  const [open, setOpen] = useState(isOpen);
  const look = () => setOpen(isOpen());
  useObserver('mutation', () => document.body, look, { childList: true });
  useObserver('mutation', () => host?.current, look, { childList: true, subtree: true, deps: [host] });
  return open;
}
