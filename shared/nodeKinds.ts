// The page-tree node kinds, shared by the parser (electron/astroParser.ts,
// electron/markdownParser.ts — `AstroNode.kind`) and the renderer's `Node`
// union (src/page/node.ts), so a kind added on one side and not the other is a
// compile error rather than a page that silently fails to decode.
//
// Only the kind strings are shared. The two node types stay separate: the
// parser's `AstroNode` is a loose bag every construction site fills, the
// renderer's `Node` is a discriminated union narrowed at page-read; the
// per-kind fields are spelled out there (src/page/node.ts).
//
// No imports: this file is loaded by the main process (type-only) and the
// renderer (the runtime list feeds the decoder).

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
