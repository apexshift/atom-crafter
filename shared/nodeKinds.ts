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
