// No imports: both processes load the runtime list — the renderer's Node
// decoder and main's page:write check (electron/parse/pageModelWire.ts) test kinds
// against it.

export const NODE_KINDS = [
  'element',
  'component',
  'text',
  'comment',
  'raw',
  'map',
  'cond',
  'branch',
  'chunk-group',
  'expr',
  'raw-line',
] as const;

export type NodeKind = (typeof NODE_KINDS)[number];
