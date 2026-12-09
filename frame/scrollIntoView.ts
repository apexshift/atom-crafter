import { rectsForPath } from './nodeMeasures.js';

// Selecting a node in the structure brings it onto the page. Only scrolls
// when the node is actually out of sight — re-selecting something already
// on screen shouldn't move the page under the user.
const SCROLL_MARGIN = 24;
// Where the page has to go for a box to be on screen, along one axis: the
// scroll position it already has when the box is comfortably inside, and
// otherwise enough to bring it in. A box longer than the viewport is aligned
// to its start rather than centred, which would push the beginning of it out.
const revealAlong = (start: number, length: number, viewport: number, at: number): number => {
  if (start >= SCROLL_MARGIN && start + length <= viewport - SCROLL_MARGIN) return at;
  const offset = length >= viewport - SCROLL_MARGIN * 2 ? SCROLL_MARGIN : (viewport - length) / 2;
  return Math.max(0, at + start - offset);
};
export const scrollPathIntoView = (p: string, occ: number) => {
  const rects = rectsForPath(p);
  if (!rects || !rects.length) return;
  // One path can render many times (a node inside a loop, a component used
  // repeatedly). Scroll to the instance being worked in, not whichever one
  // happens to come first in the document.
  const r = rects[occ] || rects[0]; // viewport-relative
  if (!r) return;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const top = revealAlong(r.y, r.h, vh, window.scrollY);
  // Sideways too. A site can be wider than the frame — full-bleed sliders,
  // a track of cards, a decorative circle hanging off the edge — and once the
  // canvas is scrolled across, everything on it reads as having slipped off
  // to the left with no scrollbar to say otherwise. Selecting something is
  // how you ask to see it, so it is also how you get back.
  const left = revealAlong(r.x, r.w, vw, window.scrollX);
  if (top === window.scrollY && left === window.scrollX) return;
  window.scrollTo({ top, left, behavior: 'smooth' });
};
