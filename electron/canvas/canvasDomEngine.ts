// The canvas iframe's DOM engine: everything the design canvas asks of the
// rendered page. This file is the entry — it wires the modules beside it and
// is the one place anything happens at import time.
//
//   pageModel       the marker/path model: the one owner of its state
//   nodeBoxes       shared shapes and box arithmetic
//   nodeMeasures    a node's boxes, classes and elements on the page
//   spacing         margin/padding and gap bands
//   pageReports     what is sent to the app, and the measure/motion loop
//   hitTest         which node (and occurrence) a pointer is over
//   outlines        the listeners that drive the above
//   inlineEdit      in-place text editing
//   pageQuery       the style panel's questions about a node
//   scrollIntoView  bringing a node onto the screen
//   frameHeight     the page height report and the vh freeze
//   frameMode       the mode class and design-mode input
//   inbound         messages from the app
//
// Electron's sandboxed preload can't require() local files: these are bundled
// into one dist/electron/preload.js (vite.preload.config.mjs).
import { ATOMCRAFTER_CLASSES } from '../../shared/inlineEditTags.js';
import { report } from './frameHeight.js';
import { installDesignInput, markFrameMode } from './frameMode.js';
import { listenForApp } from './inbound.js';
import { startOutlines } from './outlines.js';

// At import, in this order: the mode class before the page paints, design
// input before the page's own capture listeners, and the app's messages
// heard from the start rather than from start() — in every frame the preload
// runs in, main frame included.
markFrameMode();
installDesignInput();
listenForApp();

const start = () => {
  report();
  startOutlines();
  // Tell the app which route this frame is on (used by interactive
  // preview mode to follow link navigation).
  try {
    window.parent.postMessage({ type: 'avb:navigated', path: location.pathname + location.search }, '*');
  } catch {
    /* ignore */
  }
  try {
    const ro = new ResizeObserver(report);
    ro.observe(document.documentElement);
    if (document.body) ro.observe(document.body);
  } catch {
    /* old engines: load event still reports */
  }
  window.addEventListener('load', report);
};

export { start, ATOMCRAFTER_CLASSES };
