// Canvas ↔ app protocol names (postMessage types, DOM markers, HMR events,
// virtual modules, preview CSS hooks). Both the Electron main/preload side
// and the morph client (served into the preview iframe) import from here so
// a rename cannot desync sender and receiver (#767).
//
// Values still use the historical `avb` spelling until the rename commit.

/** Short prefix shared by message types, markers, CSS hooks, and cache dir. */
export const PROTOCOL_PREFIX = 'avb' as const;

export const MSG = {
  canvasReady: 'avb:canvas-ready',
  checkEditable: 'avb:check-editable',
  checkEditableResult: 'avb:check-editable-result',
  clickNode: 'avb:click-node',
  frameworkPreview: 'avb:framework-preview',
  hoverNode: 'avb:hover-node',
  keydown: 'avb:keydown',
  modifiers: 'avb:modifiers',
  navigated: 'avb:navigated',
  nodeClasses: 'avb:node-classes',
  nodeStates: 'avb:node-states',
  openNode: 'avb:open-node',
  pageHeight: 'avb:page-height',
  patchNow: 'avb:patch-now',
  query: 'avb:query',
  queryResult: 'avb:query-result',
  rects: 'avb:rects',
  reloadStyles: 'avb:reload-styles',
  renderedNodes: 'avb:rendered-nodes',
  scrollTo: 'avb:scroll-to',
  setVh: 'avb:set-vh',
  textEditCancel: 'avb:text-edit-cancel',
  textEditCommit: 'avb:text-edit-commit',
  textEditStart: 'avb:text-edit-start',
  track: 'avb:track',
} as const;

export type CanvasMsgType = (typeof MSG)[keyof typeof MSG];

/** CustomEvent / Vite HMR event names on the preview page. */
export const EVENT = {
  morphed: 'avb:morphed',
  pageChanged: 'avb:page-changed',
  stylesChanged: 'avb:styles-changed',
} as const;

/** DOM attributes written into the preview markup (not project source on disk). */
export const ATTR = {
  path: 'data-avb-p',
  markerStart: 'data-avb-s',
  markerEnd: 'data-avb-e',
  marker: (kind: 's' | 'e'): string => (kind === 's' ? ATTR.markerStart : ATTR.markerEnd),
} as const;

/** HTML comment marker prefixes: `avb-s:path` / `avb-e:path`. */
export const COMMENT = {
  startPrefix: 'avb-s:',
  endPrefix: 'avb-e:',
  /** True when a Comment's data is a start/end path marker. */
  isAnchorData: (data: string): boolean => /^avb-[se]:/.test(data),
  prefix: (kind: 's' | 'e'): string => `avb-${kind}:`,
  start: (path: string): string => `avb-s:${path}`,
  end: (path: string): string => `avb-e:${path}`,
  htmlStart: (path: string): string => `<!--avb-s:${path}-->`,
  htmlEnd: (path: string): string => `<!--avb-e:${path}-->`,
  html: (kind: 's' | 'e', path: string): string => `<!--avb-${kind}:${path}-->`,
} as const;

/** Location hash that marks a design-mode / editor preview frame. */
export const HASH = {
  design: 'avb-design',
} as const;

export const CSS = {
  editActive: 'avb-edit-active',
  isEmpty: 'avb-is-empty',
  vhVar: '--avb-vh',
  fontPrefix: 'avb-font-',
} as const;

export const DOM_ID = {
  stage: 'avb-stage',
  empty: 'avb-empty',
  editTooltip: 'avb-edit-tooltip',
  editStyle: 'avb-edit-style',
  designStyle: 'avb-design-style',
  vhOverride: 'avb-vh-override',
} as const;

export const VIRTUAL = {
  morphId: 'virtual:avb-morph',
  morphResolved: '\0virtual:avb-morph',
  morphPlugin: 'avb-morph',
  markersPlugin: 'avb-node-markers',
  previewRoute: 'avb-preview-route',
} as const;

/** Preview-only cache under the project's `node_modules/`. */
export const CACHE_DIR = '.avb' as const;

/** Query keys on `*.html?raw` imports used only by the marked preview build. */
export const RAW_QUERY = {
  mark: 'avb',
  group: 'avbg',
} as const;

/** Cache-bust query on style modules after a live patch. */
export const RELOAD_QUERY = 'avbReload' as const;

/** Injected Astro routes for palette preview / path / content sampling. */
export const ROUTE = {
  prefix: '/__avb',
  preview: '/__avb/preview',
  paths: '/__avb/paths',
  data: '/__avb/data',
} as const;

/** MIME types used on the app's internal drag-and-drop payloads. */
export const DND = {
  page: 'avb/page',
  component: 'avb/component',
  node: 'avb/node',
  asset: 'avb/asset',
} as const;

/** CSS selector for start/end `<template>` markers. */
export const TEMPLATE_MARKERS_SELECTOR = `template[${ATTR.markerStart}],template[${ATTR.markerEnd}]`;
