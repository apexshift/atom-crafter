// Markdown, MDX and Markdoc entries: YAML frontmatter over a body.
//
// The body is never touched. MDX bodies hold imports, JSX and the odd
// `export const`; Markdoc bodies hold {% tags %}; markdown bodies hold whatever
// the author typed. None of it survives a reformat, none of it is the editor's
// business, and all of it is preserved by only ever replacing the frontmatter
// span — or, when the body itself is edited, only the body span.

import * as yaml from './yaml.ts';

export interface FrontmatterEdit {
  path: Array<string | number>;
  value: unknown;
  rename?: string;
}

export interface FrontmatterParseResult {
  data: unknown;
  frontmatter: string | null;
  body: string;
  offset: number;
}

const FRONTMATTER = /^(---)([ \t]*\r?\n)([\s\S]*?)(\r?\n)(---)([ \t]*)(\r?\n?)/;

/** { data, body, frontmatter } — data is null when the file has no frontmatter. */
export function parse(text: string): FrontmatterParseResult {
  const m = text.match(FRONTMATTER);
  if (!m) return { data: null, frontmatter: null, body: text, offset: 0 };
  const frontmatter = m[3];
  if (frontmatter === undefined) {
    return { data: null, frontmatter: null, body: text, offset: 0 };
  }
  return {
    data: yaml.parseData(frontmatter + '\n') ?? {},
    frontmatter,
    body: text.slice(m[0].length),
    offset: m[0].length,
  };
}

export const parseData = (text: string): unknown => parse(text).data;

/**
 * Applies edits to the frontmatter, and replaces the body when `body` is given.
 * A file with no frontmatter grows one; a file whose body is not passed keeps
 * the bytes it had.
 */
export function applyEdits(
  text: string,
  edits: FrontmatterEdit[],
  options: { body?: string } = {}
): string {
  const { body } = options;
  const m = text.match(FRONTMATTER);
  if (!m) {
    if (!edits.length) return body === undefined ? text : body;
    const block = yaml.applyEdits('', edits).replace(/\n?$/, '\n');
    return `---\n${block}---\n${body === undefined ? text : body}`;
  }
  const fmBody = m[3];
  if (fmBody === undefined) {
    if (!edits.length) return body === undefined ? text : body;
    const block = yaml.applyEdits('', edits).replace(/\n?$/, '\n');
    return `---\n${block}---\n${body === undefined ? text : body}`;
  }
  const written = edits.length
    ? yaml.applyEdits(fmBody + '\n', edits).replace(/\n$/, '')
    : fmBody;
  const head = `${m[1]}${m[2]}${written}${m[4]}${m[5]}${m[6]}${m[7]}`;
  return head + (body === undefined ? text.slice(m[0].length) : body);
}

export const DELETE = yaml.DELETE;
