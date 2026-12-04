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
