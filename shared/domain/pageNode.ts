import type { NodeKind } from '../nodeKinds.ts';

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
  source?: string | undefined;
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
  mdUnclosed?: boolean | undefined;
  mdRaw?: string;
  mdGap?: string;
  mdTrail?: string;
  mdSetext?: string;
  mdImage?: boolean;
  mdMarker?: string;
  mdLoose?: boolean | undefined;
  mdNumbers?: number[] | undefined;
};

export type ComponentNode = Tag & { kind: 'component' };

export type TextNode = Trivia & { kind: 'text'; value: string; source?: string | undefined };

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
  source?: string | undefined;
  children: Node[];
};

/** `{test ? ( … ) : ( … )}` or `{test && ( … )}`; children are its branches. */
export type CondNode = Trivia & {
  kind: 'cond';
  op: '?' | '&&';
  test: string;
  source?: string | undefined;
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

// ---------------------------------------------------------------------------
// Reading across kinds
// ---------------------------------------------------------------------------

/** Kinds that hold child nodes. A void element's `children` is null. */
export type ParentNode = ElementNode | ComponentNode | MapNode | CondNode | BranchNode | ChunkGroupNode;
/** An element or a component: a tag with attributes. */
export type TagNode = ElementNode | ComponentNode;
/** Kinds that carry attributes. */
export type PropsNode = TagNode | RawNode;

const PARENT_KINDS: ReadonlySet<NodeKind> = new Set(['element', 'component', 'map', 'cond', 'branch', 'chunk-group']);

/** Narrow to one variant by its tag. */
export const isKind = <K extends NodeKind>(n: Node, kind: K): n is Extract<Node, { kind: K }> => n.kind === kind;
export const isParent = (n: Node): n is ParentNode => PARENT_KINDS.has(n.kind);
export const isTag = (n: Node): n is TagNode => n.kind === 'element' || n.kind === 'component';
export const hasProps = (n: Node): n is PropsNode => isTag(n) || n.kind === 'raw';

/** The node's children; null for a void element, undefined for a kind (or a node) that has none. */
export function childrenOf(n: Node | null | undefined): Node[] | null | undefined {
  return n && isParent(n) ? n.children : undefined;
}

/** The node's attributes, or undefined for a kind that has none. */
export function propsOf(n: Node | null | undefined): Props | undefined {
  return n && hasProps(n) ? n.props : undefined;
}

/** The tag, raw-block, branch or chunk-group name; undefined for unnamed kinds. */
export function nameOf(n: Node | null | undefined): string | undefined {
  switch (n?.kind) {
    case 'element':
    case 'component':
    case 'raw':
    case 'branch':
    case 'chunk-group':
      return n.name;
    default:
      return undefined;
  }
}

export function chunkFileOf(n: Node | null | undefined): string | undefined {
  return n && (n.kind === 'chunk-group' || isTag(n)) ? n.chunkFile : undefined;
}
