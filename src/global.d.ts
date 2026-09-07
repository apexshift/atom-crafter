// Ambient declarations for globals the tsc gate must know about.

// The preload bridge exposed by electron/preload.js.
interface Window {
  avb: any;
  // jsdom exposes DOM constructors on the window object; TypeScript's Window
  // interface doesn't model them as indexed properties, so we add the ones
  // our test helpers need.
  Element: typeof Element;
  Range: typeof Range;
  MutationObserver: typeof MutationObserver;
  Node: typeof Node;
  MouseEvent: typeof MouseEvent;
  MessageEvent: typeof MessageEvent;
}

// The Webflow designer API — present only in the Webflow editor context.
declare const webflow: any;
