// consumer: page-read boundary (pageRepo.read decodes through it) and every page-tree walker.
// The page tree as a discriminated union, tagged by `kind`, plus the decoder
// that narrows wire JSON into it at page-read.
//
// The wire (shared/ipcContracts.ts) keeps `kind: string` and `model: unknown`;
// narrowing happens here, on the renderer side of the boundary, so Electron
// never imports these types. The variant fields mirror what electron/
// astroParser.ts and electron/parse/markdownParser.ts actually construct for each
// kind — a comment cannot be asked for `src`.
//
// The decoder checks, it does not copy: a valid model comes back as the same
// object, so round-trip fields the types don't name (a JSON key the parser
// adds later, say) still reach the writer untouched. It only stops them being
// readable as typed fields.
//
// This union is the renderer's only page-tree type: pageModel.ts re-exports
// it, and code reading across kinds goes through isParent / childrenOf /
// propsOf / nameOf below rather than a field every node pretends to have.

import { nameOf, type Node, type PropValue, type TagNode } from '../../shared/domain/pageNode.ts';
import { NODE_KINDS, type NodeKind } from '../../shared/nodeKinds.ts';
import type { PageImport } from './pageModel';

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

/**
 * A page model whose tree has been through the decoder. The model-level fields
 * mirror electron/parse/astroParser.ts's PageModel, round-trip ones included.
 */
export type DecodedPageModel = {
  nodes: Node[];
  imports: PageImport[];
  frontmatterLead?: string;
  extraFrontmatter?: string;
  extraFrontmatterSpaced?: boolean;
  hadFrontmatter?: boolean;
  frontmatterLang?: string;
  trailingBlank?: number;
  bodyStart?: number;
  layoutPath?: string | null;
  format?: string;
  esm?: string | string[];
  mdEol?: string;
  mdEndsWithNewline?: boolean;
  mdHasFrontmatter?: boolean;
};

// ---------------------------------------------------------------------------
// Decoder
// ---------------------------------------------------------------------------

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const optStr = (v: unknown): boolean => v === undefined || isStr(v);

function isPropValue(v: unknown): v is PropValue {
  if (!isRecord(v)) return false;
  switch (v['type']) {
    case 'bare':
      return true;
    case 'string':
    case 'expr':
    case 'spread':
      return isStr(v['value']);
    default:
      return false;
  }
}

function propsOk(v: unknown): boolean {
  if (v === undefined) return true;
  if (!isRecord(v)) return false;
  return Object.values(v).every((p) => p === undefined || isPropValue(p));
}

const KINDS: ReadonlySet<string> = new Set(NODE_KINDS);
const isNodeKind = (v: unknown): v is NodeKind => isStr(v) && KINDS.has(v);

/** Why `input` is not a Node, or null when it is. Names the first offender. */
function whyNotNode(input: unknown): string | null {
  if (!isRecord(input)) return 'a node that is not an object';
  const kind = input['kind'];
  if (!isNodeKind(kind)) return `a node of unknown kind "${String(kind)}"`;
  if (!isStr(input['id'])) return `a ${kind} node without an id`;
  const badField = (field: string): string => `a ${kind} node with a bad "${field}"`;

  const childrenProblem = (required: boolean): string | null => {
    const kids = input['children'];
    if (kids === undefined || kids === null) return required ? badField('children') : null;
    if (!Array.isArray(kids)) return badField('children');
    for (const kid of kids) {
      const why = whyNotNode(kid);
      if (why) return why;
    }
    return null;
  };

  switch (kind) {
    case 'element':
    case 'component':
      if (!isStr(input['name'])) return badField('name');
      if (!propsOk(input['props'])) return badField('props');
      return childrenProblem(false);
    case 'text':
    case 'expr':
    case 'raw-line':
      return isStr(input['value']) ? null : badField('value');
    case 'comment':
      return optStr(input['value']) ? null : badField('value');
    case 'raw':
      if (!optStr(input['name'])) return badField('name');
      if (!optStr(input['inner'])) return badField('inner');
      return propsOk(input['props']) ? null : badField('props');
    case 'map':
      return isStr(input['head']) ? childrenProblem(true) : badField('head');
    case 'cond':
      if (input['op'] !== '?' && input['op'] !== '&&') return badField('op');
      return isStr(input['test']) ? childrenProblem(true) : badField('test');
    case 'branch':
      return isStr(input['name']) ? childrenProblem(true) : badField('name');
    case 'chunk-group':
      if (!isStr(input['name'])) return badField('name');
      return isStr(input['chunkFile']) ? childrenProblem(true) : badField('chunkFile');
    default: {
      // Every NodeKind is a case above; adding a kind without one fails to compile.
      const unhandled: never = kind;
      return `a node of unknown kind "${String(unhandled)}"`;
    }
  }
}

function whyNotPageModel(input: unknown): string | null {
  if (!isRecord(input)) return 'a page model that is not an object';
  if (!Array.isArray(input['imports'])) return 'a page model without imports';
  const nodes = input['nodes'];
  if (!Array.isArray(nodes)) return 'a page model without nodes';
  for (const n of nodes) {
    const why = whyNotNode(n);
    if (why) return why;
  }
  return null;
}

export function isNode(input: unknown): input is Node {
  return whyNotNode(input) === null;
}

export function isDecodedPageModel(input: unknown): input is DecodedPageModel {
  return whyNotPageModel(input) === null;
}

/** `input` narrowed to a Node (the same object), or null when it isn't one. */
export function asNode(input: unknown): Node | null {
  return isNode(input) ? input : null;
}

/** `input` narrowed to a decoded page model (the same object), or null. */
export function asPageModel(input: unknown): DecodedPageModel | null {
  return isDecodedPageModel(input) ? input : null;
}

/**
 * The decoder with its reason: either the narrowed model, or why it is not
 * one — the reject path page-read uses to fall back to source only.
 */
export function decodePageModel(
  input: unknown
): { model: DecodedPageModel; reason: null } | { model: null; reason: string } {
  if (isDecodedPageModel(input)) return { model: input, reason: null };
  return { model: null, reason: whyNotPageModel(input) ?? 'an unreadable page model' };
}
