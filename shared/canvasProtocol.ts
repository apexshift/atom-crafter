// Canvas ↔ app protocol names (postMessage types, DOM markers, HMR events,
// virtual modules, preview CSS hooks). Both the Electron main/preload side
// and the morph client (served into the preview iframe) import from here so
// a rename cannot desync sender and receiver (#767).

/** Short prefix shared by message types, markers, CSS hooks, and cache dir. */
export const PROTOCOL_PREFIX = 'atom' as const;

export const MSG = {
  canvasReady: 'atom:canvas-ready',
  checkEditable: 'atom:check-editable',
  checkEditableResult: 'atom:check-editable-result',
  clickNode: 'atom:click-node',
  frameworkPreview: 'atom:framework-preview',
  hoverNode: 'atom:hover-node',
  interaction: 'atom:interaction',
  layerPreview: 'atom:layer-preview',
  layerPreviewResult: 'atom:layer-preview-result',
  columnGuides: 'atom:column-guides',
  canvasHide: 'atom:canvas-hide',
  keydown: 'atom:keydown',
  modifiers: 'atom:modifiers',
  navigated: 'atom:navigated',
  nodeClasses: 'atom:node-classes',
  nodeStates: 'atom:node-states',
  openNode: 'atom:open-node',
  pageHeight: 'atom:page-height',
  patchNow: 'atom:patch-now',
  query: 'atom:query',
  queryResult: 'atom:query-result',
  rects: 'atom:rects',
  reloadStyles: 'atom:reload-styles',
  renderedNodes: 'atom:rendered-nodes',
  scrollTo: 'atom:scroll-to',
  setVh: 'atom:set-vh',
  stylePreview: 'atom:style-preview',
  textEditCancel: 'atom:text-edit-cancel',
  textEditCommit: 'atom:text-edit-commit',
  textEditStart: 'atom:text-edit-start',
  track: 'atom:track',
} as const;

export type CanvasMsgType = (typeof MSG)[keyof typeof MSG];

/** CustomEvent / Vite HMR event names on the preview page. */
export const EVENT = {
  morphed: 'atom:morphed',
  pageChanged: 'atom:page-changed',
  stylesChanged: 'atom:styles-changed',
} as const;

/** DOM attributes written into the preview markup (not project source on disk). */
export const ATTR = {
  path: 'data-atom-path',
  markerStart: 'data-atom-start',
  markerEnd: 'data-atom-end',
  canvasHidden: 'data-atom-canvas-hidden',
  marker: (kind: 's' | 'e'): string => (kind === 's' ? ATTR.markerStart : ATTR.markerEnd),
} as const;

export const COMMENT = {
  startPrefix: 'atom-start:',
  endPrefix: 'atom-end:',
  /** True when a Comment's data is a start/end path marker. */
  isAnchorData: (data: string): boolean => /^atom-(start|end):/.test(data),
  prefix: (kind: 's' | 'e'): string => (kind === 's' ? COMMENT.startPrefix : COMMENT.endPrefix),
  start: (path: string): string => `${COMMENT.startPrefix}${path}`,
  end: (path: string): string => `${COMMENT.endPrefix}${path}`,
  htmlStart: (path: string): string => `<!--${COMMENT.start(path)}-->`,
  htmlEnd: (path: string): string => `<!--${COMMENT.end(path)}-->`,
  html: (kind: 's' | 'e', path: string): string => `<!--${COMMENT.prefix(kind)}${path}-->`,
} as const;

/** Location hash that marks a design-mode / editor preview frame. */
export const HASH = {
  design: 'atom-design',
} as const;

export const CSS = {
  editActive: 'atom-edit-active',
  isEmpty: 'atom-is-empty',
  vhVar: '--atom-vh',
  fontPrefix: 'atom-font-',
} as const;

export const DOM_ID = {
  stage: 'atom-stage',
  empty: 'atom-empty',
  editTooltip: 'atom-edit-tooltip',
  editStyle: 'atom-edit-style',
  designStyle: 'atom-design-style',
  columnGuides: 'atom-column-guides',
  columnGuidesStyle: 'atom-column-guides-style',
  canvasHideStyle: 'atom-canvas-hide-style',
  vhOverride: 'atom-vh-override',
} as const;

export const VIRTUAL = {
  morphId: 'virtual:atom-morph',
  morphResolved: '\0virtual:atom-morph',
  morphPlugin: 'atom-morph',
  markersPlugin: 'atom-node-markers',
  previewRoute: 'atom-preview-route',
} as const;

/** Preview-only cache under the project's `node_modules/`. */
export const CACHE_DIR = '.atom' as const;

/** Query keys on `*.html?raw` imports used only by the marked preview build. */
export const RAW_QUERY = {
  mark: 'atom',
  group: 'atomg',
} as const;

/** Cache-bust query on style modules after a live patch. */
export const RELOAD_QUERY = 'atomReload' as const;

/** Injected Astro routes for palette preview / path / content sampling. */
export const ROUTE = {
  prefix: '/__atom',
  preview: '/__atom/preview',
  paths: '/__atom/paths',
  data: '/__atom/data',
} as const;

/** MIME types used on the app's internal drag-and-drop payloads. */
export const DND = {
  page: 'atom/page',
  component: 'atom/component',
  node: 'atom/node',
  asset: 'atom/asset',
} as const;

/** CSS selector for start/end `<template>` markers. */
export const TEMPLATE_MARKERS_SELECTOR = `template[${ATTR.markerStart}],template[${ATTR.markerEnd}]`;
