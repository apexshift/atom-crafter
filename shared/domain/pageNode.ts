export type PropValue =
  | { type: 'string'; value: string }
  | { type: 'expr'; value: string }
  | { type: 'bare' }
  | { type: 'spread'; value: string };

export type Props = Record<string, PropValue | undefined>;

/** Source positions and layout every node may carry for round-tripping. */
type Trivia = {
  id: string;
  start?: number;
  end?: number;
  blankBefore?: number;
  blankAfter?: number;
  /** Markdown: blank lines above this block. */
  mdBlanksBefore?: number;
  /** Markdown: the original inline HTML this block was parsed from. */
  mdSource?: string;
};

/** What an element and a component share: a tag, its attributes, its children. */
type Tag = Trivia & {
  name: string;
  props?: Props;
  children?: Node[] | null;
  /** Original inner text, kept when written across several lines. */
  source?: string;
  attrSource?: string;
  closeSource?: string;
  tightClose?: boolean;
  /** Set when the content is a chunk import's file, inlined. */
  chunkFile?: string;
  chunkAggregate?: boolean;
  dynamicTag?: boolean;
  astroAsset?: boolean;
};

export type ElementNode = Tag & {
  kind: 'element';
  // Markdown round-trip — only blocks the markdown parser builds carry these.
  mdIndent?: string;
  mdFence?: string;
  mdInfo?: string;
  mdUnclosed?: boolean;
  mdRaw?: string;
  mdGap?: string;
  mdTrail?: string;
  mdSetext?: string;
  mdImage?: boolean;
  mdMarker?: string;
  mdLoose?: boolean;
  mdNumbers?: number[];
};

export type ComponentNode = Tag & { kind: 'component' };

export type TextNode = Trivia & { kind: 'text'; value: string; source?: string };

export type CommentNode = Trivia & { kind: 'comment'; value?: string; jsx?: boolean };

/** `<style>` / `<script>`: attributes parsed, body kept verbatim. */
export type RawNode = Trivia & {
  kind: 'raw';
  name?: string;
  props?: Props;
  attrSource?: string;
  inner?: string;
};

/** `{list.map((x) => ( … ))}` — `head` is the normalized text up to the body. */
export type MapNode = Trivia & {
  kind: 'map';
  head: string;
  headSource?: string;
  bare?: boolean;
  body?: string[];
  source?: string;
  children: Node[];
};

/** `{test ? ( … ) : ( … )}` or `{test && ( … )}`; children are its branches. */
export type CondNode = Trivia & {
  kind: 'cond';
  op: '?' | '&&';
  test: string;
  source?: string;
  children: Node[];
};

export type BranchNode = Trivia & { kind: 'branch'; name: string; children: Node[] };

/** One member of a joined chunk aggregate — synthetic, not in page source. */
export type ChunkGroupNode = Trivia & {
  kind: 'chunk-group';
  name: string;
  chunkFile: string;
  children: Node[];
};

export type ExprNode = Trivia & { kind: 'expr'; value: string };

export type RawLineNode = Trivia & { kind: 'raw-line'; value: string; mdEsm?: boolean };

export type Node =
  | ElementNode
  | ComponentNode
  | TextNode
  | CommentNode
  | RawNode
  | MapNode
  | CondNode
  | BranchNode
  | ChunkGroupNode
  | ExprNode
  | RawLineNode;
