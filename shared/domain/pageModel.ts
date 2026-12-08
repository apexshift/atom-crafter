import { NODE_KINDS, type NodeKind } from '../nodeKinds.ts';
import type { Node, PropValue } from './pageNode.ts';

export interface PageImport {
  name: string;
  path: string;
  quote?: string | undefined;
  named?: boolean | undefined;
  imported?: string | undefined;
  typeOnly?: boolean | undefined;
  at?: number | undefined;
}

export interface PageModel {
  imports: PageImport[];
  frontmatterLead?: string | undefined;
  extraFrontmatter?: string | undefined;
  extraFrontmatterSpaced?: boolean | undefined;
  hadFrontmatter?: boolean | undefined;
  trailingBlank?: number | undefined;
  nodes: Node[];
  bodyStart?: number | undefined;
  format?: string | undefined;
  esm?: string | string[] | undefined;
  mdEol?: string | undefined;
  mdEndsWithNewline?: boolean | undefined;
  mdHasFrontmatter?: boolean | undefined;
  frontmatterLang?: string | undefined;
  layoutPath?: string | null | undefined;
}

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
      const unhandled: never = kind;
      return `a node of unknown kind "${String(unhandled)}"`;
    }
  }
}

const isImport = (v: unknown): boolean => isRecord(v) && isStr(v['name']) && isStr(v['path']);

function whyNotPageModel(input: unknown): string | null {
  if (!isRecord(input)) return 'a page model that is not an object';
  const imports = input['imports'];
  if (!Array.isArray(imports)) return 'a page model without imports';
  if (!imports.every(isImport)) return 'an import without a name and a path';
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

function isPageModel(input: unknown): input is PageModel {
  return whyNotPageModel(input) === null;
}

export function decodePageModel(input: unknown): { model: PageModel; reason: null } | { model: null; reason: string } {
  if (isPageModel(input)) return { model: input, reason: null };
  return { model: null, reason: whyNotPageModel(input) ?? 'an unreadable page model' };
}
