import { decodeEntities } from '../htmlText.ts';

export const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

export const RAW_ELEMENTS = new Set(['style', 'script']);

export const TAG_RE = /<([A-Za-z][\w.-]*)((?:[^>"'{]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})*?)(\/?)>/y;

export function skipStringOrComment(str: string, i: number): number {
  const ch = str.charAt(i);

  if (ch === '`') {
    i++;
    while (i < str.length && str.charAt(i) !== ch) {
      if (str.charAt(i) === '\\') i++;
      i++;
    }
    return i + 1;
  }
  if (ch === '"' || ch === "'") {

    let j = i + 1;
    while (j < str.length && str.charAt(j) !== ch && str.charAt(j) !== '\n') {
      j += str.charAt(j) === '\\' ? 2 : 1;
    }
    return str.charAt(j) === ch ? j + 1 : i;
  }
  if (ch === '/' && str.charAt(i + 1) === '/') {

    if (str.charAt(i - 1) === ':') return i;
    const nl = str.indexOf('\n', i + 2);
    return nl === -1 ? str.length : nl;
  }
  if (ch === '/' && str.charAt(i + 1) === '*') {
    const end = str.indexOf('*/', i + 2);
    return end === -1 ? str.length : end + 2;
  }
  return i;
}

export function findMatchingBrace(str: string, start: number): number {
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    const skipped = skipStringOrComment(str, i);
    if (skipped !== i) {
      i = skipped - 1;
      continue;
    }
    const ch = str.charAt(i);
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function findMatchingParen(str: string, start: number): number {
  let depth = 0;
  for (let i = start; i < str.length; i++) {
    const skipped = skipStringOrComment(str, i);
    if (skipped !== i) {
      i = skipped - 1;
      continue;
    }
    const ch = str.charAt(i);
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export const normalizeHead = (text: string): string => text.replace(/\s+/g, ' ').trim();

export function dedentHead(text: string): string {
  const lines = text.split('\n');
  while (lines.length && !(lines[0] ?? '').trim()) lines.shift();
  if (lines.length < 2) return normalizeHead(text);
  const indents = lines
    .filter((l) => l.trim())
    .map((l) => {
      const m = l.match(/^[ \t]*/);
      return m && m[0] !== undefined ? m[0].length : 0;
    });
  const common = Math.min(...indents);
  return lines.map((l) => (l.trim() ? l.slice(common) : '')).join('\n').trimEnd();
}

export function topLevelStatements(src: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src.charAt(i);
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (c === ';' && depth === 0) {
      out.push(src.slice(start, i));
      start = i + 1;
    } else if (c === '\n' && depth === 0) {

      if (/^\s*(const|let|return)\b/.test(src.slice(i))) {
        out.push(src.slice(start, i));
        start = i + 1;
      }
    }
  }
  const tail = src.slice(start);
  if (tail.trim()) out.push(tail);
  return out;
}

export function splitBlockLoopBody(block: string): { body: string[]; markup: string } | null {
  const statements = topLevelStatements(block);
  if (!statements.length) return null;
  const body: string[] = [];
  for (let i = 0; i < statements.length; i++) {
    const text = (statements[i] ?? '').trim();
    if (!text) continue;
    if (/^return\b/.test(text)) {

      if (statements.slice(i + 1).some((rest) => rest.trim())) return null;
      let markup = text.slice('return'.length).trim();
      while (markup.startsWith('(') && findMatchingParen(markup, 0) === markup.length - 1) {
        markup = markup.slice(1, -1).trim();
      }
      if (!markup.startsWith('<')) return null;
      return { body, markup };
    }
    if (!/^(const|let)\s/.test(text)) return null;
    body.push(text.replace(/;*$/, ';'));
  }
  return null;
}

export const blockHead = (head: string): string => head.replace(/\($/, '{');

export function topLevelOps(src: string): Array<{ op: string; at: number }> {
  const out = [];
  let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const skipped = skipStringOrComment(src, i);
    if (skipped !== i) {
      i = skipped - 1;
      continue;
    }
    const ch = src.charAt(i);
    if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      continue;
    }

    if (ch === '<' && /[A-Za-z/]/.test(src.charAt(i + 1) || '')) {
      let j = i + 1;
      while (j < src.length) {
        const s = skipStringOrComment(src, j);
        if (s !== j) {
          j = s;
          continue;
        }
        if (src.charAt(j) === '>') break;
        j++;
      }
      i = j;
      continue;
    }
    if (depth !== 0) continue;
    if (ch === '?') {
      if (src.charAt(i + 1) === '?' || src.charAt(i + 1) === '.') i++;
      else out.push({ op: '?', at: i });
    } else if (ch === ':') {
      out.push({ op: ':', at: i });
    } else if (ch === '&' && src.charAt(i + 1) === '&') {
      out.push({ op: '&&', at: i });
      i++;
    }
  }
  return out;
}

export function findMatchingClose(str: string, from: number, name: string): number {
  const tag = escapeRe(name);
  const re = new RegExp(
    `<!--|<(script|style)(?=[\\s/>])|<${tag}(?=[\\s/>])(?:[^>"']|"[^"]*"|'[^']*')*?(/?)>|</${tag}\\s*>`,
    'g'
  );
  re.lastIndex = from;
  let depth = 1;
  let m;
  while ((m = re.exec(str)) !== null) {
    const [full, raw, selfClose] = m;
    if (full === '<!--') {
      const end = str.indexOf('-->', m.index + 4);
      re.lastIndex = end === -1 ? m.index + 4 : end + 3;
      continue;
    }
    if (raw) {
      const end = str.indexOf(`</${raw}`, m.index + full.length);
      const after = end === -1 ? -1 : str.indexOf('>', end);
      re.lastIndex = after === -1 ? m.index + full.length : after + 1;
      continue;
    }
    if (full.startsWith('</')) {
      depth--;
      if (depth === 0) return m.index;
    } else if (selfClose !== '/') {
      depth++;
    }
  }
  return -1;
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function collapseText(raw: string): string {
  return (
    (/^\s/.test(raw) ? ' ' : '') + collapseWhitespace(raw) + (/\s$/.test(raw) ? ' ' : '')
  );
}

export function textValue(raw: string): string {
  return decodeEntities(collapseText(raw));
}
