import { renameClassInCss } from '../css/renameClass.ts';
import type { BlockedReason, ClassSite } from '../../shared/classRename.ts';
import { CLASS_ATTR, isBoundAttr, MARKUP_EXTENSIONS, SCRIPT_EXTENSIONS, readBalanced, readQuoted, readStatic, readTemplate } from './classSource.ts';

export type FileKind = 'stylesheet' | 'markup' | 'jsx' | 'script';
export type Spot = Omit<ClassSite, 'file'>;
export type BlockedSpot = Spot & { reason: Exclude<BlockedReason, 'external-stylesheet'> };
export type ClassUses = { text: string; rewrites: Spot[]; blocked: BlockedSpot[] };

type Range = { start: number; end: number };
type Edit = Range & { text: string };

const EXCERPT_MAX = 120;

export function fileKind(fileName: string): FileKind | null {
  const ext = /\.[^./\\]+$/.exec(fileName)?.[0].toLowerCase() ?? '';
  if (ext === '.css') return 'stylesheet';
  if (ext === '.jsx' || ext === '.tsx') return 'jsx';
  if (MARKUP_EXTENSIONS.has(ext)) return 'markup';
  if (SCRIPT_EXTENSIONS.has(ext)) return 'script';
  return null;
}

export function lineExcerpt(text: string, line: number): string {
  const row = (text.split('\n')[line - 1] ?? '').trim();
  return row.length > EXCERPT_MAX ? `${row.slice(0, EXCERPT_MAX - 1)}…` : row;
}

function escapeRe(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function wordPattern(name: string): RegExp {
  return new RegExp(`(^|\\s)${escapeRe(name)}(?=\\s|$)`, 'g');
}

export function renameClassWords(value: string, from: string, to: string): string {
  return value.replace(wordPattern(from), `$1${to}`);
}

export function renameClassInExpression(expression: string, from: string, to: string): string {
  const lead = expression.length - expression.trimStart().length;
  const literal = readStatic(expression);
  if (!literal?.static) return expression;
  const start = lead + 1;
  const end = lead + literal.end - 1;
  return expression.slice(0, start) + renameClassWords(expression.slice(start, end), from, to) + expression.slice(end);
}

function hasWord(value: string, name: string): boolean {
  return value.split(/\s+/).includes(name);
}

function templateBuilds(parts: readonly string[], name: string): boolean {
  return parts.some((part, k) => {
    const before = k < parts.length - 1 ? part.split(/\s+/).pop() : '';
    const after = k > 0 ? part.split(/\s+/)[0] : '';
    return (!!before && name.startsWith(before)) || (!!after && name.endsWith(after));
  });
}

function expressionMentions(source: string, name: string): boolean {
  if (new RegExp(`(?<![\\w-])${escapeRe(name)}(?![\\w-])`).test(source)) return true;
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    if (c === '"' || c === "'") {
      i = (readQuoted(source, i)?.end ?? i + 1) - 1;
    } else if (c === '`') {
      const template = readTemplate(source, i);
      if (template && templateBuilds(template.parts, name)) return true;
      i = (template?.end ?? i + 1) - 1;
    }
  }
  return false;
}

function inside(ranges: readonly Range[], at: number): Range | undefined {
  return ranges.find((r) => at >= r.start && at < r.end);
}

function tagBodies(text: string, tag: string): Range[] {
  const out: Range[] = [];
  for (const m of text.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, 'gi'))) {
    const start = m.index + m[0].indexOf('>') + 1;
    out.push({ start, end: start + (m[1]?.length ?? 0) });
  }
  return out;
}

function frontmatter(text: string): Range[] {
  const m = /^(\s*---\r?\n)([\s\S]*?)\r?\n---/.exec(text);
  return m?.[1] !== undefined && m[2] !== undefined ? [{ start: m[1].length, end: m[1].length + m[2].length }] : [];
}

function readLineString(text: string, i: number): Range | null {
  const quote = text[i];
  for (let j = i + 1; j < text.length; j += 1) {
    const c = text[j];
    if (c === '\\') j += 1;
    else if (c === quote) return { start: i + 1, end: j };
    else if (c === '\n') return null;
  }
  return null;
}

class Scan {
  readonly edits: Edit[] = [];
  readonly rewrites = new Set<number>();
  readonly blocked = new Map<string, BlockedSpot['reason']>();

  constructor(readonly text: string, readonly from: string, readonly to: string) {}

  block(at: number, reason: BlockedSpot['reason'], end = this.text.length): void {
    const hit = this.text.indexOf(this.from, at);
    this.blocked.set(`${this.lineAt(hit >= 0 && hit < end ? hit : at)}:${reason}`, reason);
  }

  rewriteWords(start: number, end: number): void {
    const raw = this.text.slice(start, end);
    const pattern = wordPattern(this.from);
    const hit = pattern.exec(raw);
    if (!hit) return;
    this.rewrites.add(this.lineAt(start + hit.index + (hit[1] ?? '').length));
    this.edits.push({ start, end, text: renameClassWords(raw, this.from, this.to) });
  }

  stylesheet({ start, end }: Range): void {
    const renamed = renameClassInCss(this.text.slice(start, end), this.from, this.to);
    if (renamed.lines.length === 0) return;
    const first = this.lineAt(start);
    for (const line of renamed.lines) this.rewrites.add(first + line - 1);
    this.edits.push({ start, end, text: renamed.css });
  }

  attributes(excluded: readonly Range[]): Range[] {
    const { text } = this;
    const consumed: Range[] = [];
    const attr = new RegExp(CLASS_ATTR);
    let m: RegExpExecArray | null;
    while ((m = attr.exec(text)) !== null) {
      if (inside(excluded, m.index)) continue;
      const kind = m[1];
      const i = attr.lastIndex;
      const c = text[i];
      let end: number | undefined;
      if (c === '"' || c === "'") {
        end = readQuoted(text, i)?.end;
        if (end === undefined) continue;
        if (!isBoundAttr(kind)) this.rewriteWords(i + 1, end - 1);
        else if (expressionMentions(text.slice(i + 1, end - 1), this.from)) this.block(i, 'class-expression', end);
      } else if (c === '`') {
        const template = readTemplate(text, i);
        if (!template) continue;
        end = template.end;
        if (template.static) this.rewriteWords(i + 1, end - 1);
        else if (expressionMentions(text.slice(i, end), this.from)) this.block(i, 'class-expression', end);
      } else if (c === '{') {
        end = readBalanced(text, i, '{', '}')?.end;
        if (end === undefined) continue;
        this.expressionAttr(kind, i + 1, end - 1);
      } else continue;
      consumed.push({ start: i, end });
      attr.lastIndex = end;
    }
    return consumed;
  }

  expressionAttr(kind: string | undefined, start: number, end: number): void {
    const source = this.text.slice(start, end);
    const literal = kind === 'class:list' ? null : readStatic(source);
    if (literal?.static) {
      const lead = source.length - source.trimStart().length;
      this.rewriteWords(start + lead + 1, start + lead + literal.end - 1);
    } else if (expressionMentions(source, this.from)) {
      this.block(start, 'class-expression', end);
    }
  }

  scripts({ start, end }: Range, skip: readonly Range[] = []): void {
    const { text, from } = this;
    let i = start;
    while (i < end) {
      const skipped = inside(skip, i);
      const c = text[i];
      const next = text[i + 1];
      if (skipped) {
        i = skipped.end;
      } else if (c === '/' && next === '/') {
        const eol = text.indexOf('\n', i);
        i = eol < 0 ? end : eol;
      } else if (c === '/' && next === '*') {
        const close = text.indexOf('*/', i + 2);
        i = close < 0 ? end : close + 2;
      } else if (c === '"' || c === "'") {
        const literal = readLineString(text, i);
        if (literal && hasWord(text.slice(literal.start, literal.end), from)) this.block(i, 'script-string', literal.end);
        i = literal ? literal.end + 1 : i + 1;
      } else if (c === '`') {
        const template = readTemplate(text, i);
        if (template && (template.parts.some((p) => hasWord(p, from)) || templateBuilds(template.parts, from))) {
          this.block(i, 'script-string', template.end);
        }
        i = template ? template.end : i + 1;
      } else {
        i += 1;
      }
    }
  }

  lineAt(offset: number): number {
    let line = 1;
    for (let k = this.text.indexOf('\n'); k >= 0 && k < offset; k = this.text.indexOf('\n', k + 1)) line += 1;
    return line;
  }


  result(): ClassUses {
    let text = this.text;
    for (const edit of [...this.edits].sort((a, b) => b.start - a.start)) {
      text = text.slice(0, edit.start) + edit.text + text.slice(edit.end);
    }
    const rewrites = [...this.rewrites].sort((a, b) => a - b).map((line) => ({ line, excerpt: lineExcerpt(this.text, line) }));
    const blocked = [...this.blocked]
      .map(([key, reason]) => ({ line: Number(key.split(':')[0]), reason }))
      .sort((a, b) => a.line - b.line)
      .map(({ line, reason }) => ({ line, excerpt: lineExcerpt(this.text, line), reason }));
    return { text, rewrites, blocked };
  }
}

export function renameClassInFile(text: string, kind: FileKind, from: string, to: string): ClassUses {
  const scan = new Scan(text, from, to);
  const whole = { start: 0, end: text.length };
  if (kind === 'stylesheet') scan.stylesheet(whole);
  else if (kind === 'script') scan.scripts(whole);
  else if (kind === 'jsx') scan.scripts(whole, scan.attributes([]));
  else {
    const scripts = [...frontmatter(text), ...tagBodies(text, 'script')];
    const styles = tagBodies(text, 'style');
    for (const style of styles) scan.stylesheet(style);
    for (const script of scripts) scan.scripts(script);
    scan.attributes([...scripts, ...styles]);
  }
  return scan.result();
}
