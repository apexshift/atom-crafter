import { nameOf, type Node, type TagNode } from '../../shared/domain/pageNode.ts';
import { NODE_KINDS, type NodeKind } from '../../shared/nodeKinds.ts';

export { NODE_KINDS, type NodeKind };

export type {
  BranchNode,
  ChunkGroupNode,
  CommentNode,
  ComponentNode,
  CondNode,
  ElementNode,
  ExprNode,
  MapNode,
  Node,
  Props,
  RawLineNode,
  RawNode,
  TextNode,
  ParentNode,
  TagNode,
  PropsNode,
} from '../../shared/domain/pageNode.ts';
export { childrenOf, hasProps, isKind, isParent, isTag, nameOf, propsOf } from '../../shared/domain/pageNode.ts';

// The union and the shared kind list name the same kinds, both ways: a kind in
// NODE_KINDS with no variant here (or a variant whose kind isn't listed) fails
// to compile.
type SameKinds = [NodeKind] extends [Node['kind']] ? ([Node['kind']] extends [NodeKind] ? true : false) : false;
true satisfies SameKinds;

/** A short noun for the node in an undo history row (#762): its name, else its kind. */
export function nodeNoun(n: Node | null | undefined): string {
  return nameOf(n) ?? n?.kind ?? 'node';
}

/**
 * The page frontmatter, selected. Not a page node — it never sits in the tree —
 * but the inspector holds it in the same slot as one.
 */
export type FrontmatterSelection = { id: 'frontmatter'; kind: 'frontmatter'; value: string };

/** What the inspector can have selected: a page node, or the frontmatter. */
export type SelectedNode = Node | FrontmatterSelection;

/**
 * Flip a tag between element and component in place (draft-safe). The two
 * variants share every Tag field, so only the tag changes.
 */
export function setTagKind(n: TagNode, kind: TagNode['kind']): void {
  Object.assign(n, { kind });
}
