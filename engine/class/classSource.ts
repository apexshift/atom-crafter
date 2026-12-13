export const MARKUP_EXTENSIONS: ReadonlySet<string> = new Set(['.astro', '.html', '.jsx', '.tsx', '.vue', '.svelte', '.mdx']);
export const SCRIPT_EXTENSIONS: ReadonlySet<string> = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.astro', '.vue', '.svelte']);

export const CLASS_ATTR = /(?<![\w:-])(v-bind:class|:class|className|class:list|class)\s*=\s*/g;

export function isBoundAttr(kind: string | undefined): boolean {
  return kind === ':class' || kind === 'v-bind:class';
}
const CLASS_LIST_ADD = /\bclassList\s*\.\s*add\s*\(/g;

export type ReadString = { value: string; end: number };
export type ReadTemplate = { value: string; parts: string[]; static: boolean; end: number };

function isClassToken(token: string): boolean {
  return /^[A-Za-z0-9_-][A-Za-z0-9_:-]*$/.test(token) && /[A-Za-z0-9]/.test(token);
}

function addTokens(out: Set<string>, raw: string): void {
  for (const token of raw.split(/\s+/)) {
    if (isClassToken(token)) out.add(token);
  }
}

export function readQuoted(text: string, i: number): ReadString | null {
  const quote = text[i];
  if (quote !== '"' && quote !== "'") return null;
  let value = '';
  let j = i + 1;
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') {
      value += text[j + 1] ?? '';
      j += 2;
      continue;
    }
    if (c === quote) return { value, end: j + 1 };
    value += c;
    j += 1;
  }
  return null;
}

export function readBalanced(text: string, i: number, open: string, close: string): { end: number } | null {
  if (text[i] !== open) return null;
  let depth = 1;
  let j = i + 1;
  while (j < text.length && depth > 0) {
    const c = text[j];
    if (c === '"' || c === "'") {
      const quoted = readQuoted(text, j);
      if (!quoted) return null;
      j = quoted.end;
      continue;
    }
    if (c === '`') {
      const template = readTemplate(text, j);
      if (!template) return null;
      j = template.end;
      continue;
    }
    if (c === open) depth += 1;
    else if (c === close) depth -= 1;
    j += 1;
  }
  if (depth !== 0) return null;
  return { end: j };
}

export function readTemplate(text: string, i: number): ReadTemplate | null {
  if (text[i] !== '`') return null;
  const parts = [''];
  let isStatic = true;
  let j = i + 1;
  const append = (s: string) => { parts[parts.length - 1] += s; };
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') {
      append(text[j + 1] ?? '');
      j += 2;
      continue;
    }
    if (c === '`') return { value: parts.join(''), parts, static: isStatic, end: j + 1 };
    if (c === '$' && text[j + 1] === '{') {
      isStatic = false;
      const inner = readBalanced(text, j + 1, '{', '}');
      if (!inner) return null;
      parts.push('');
      j = inner.end;
      continue;
    }
    append(c ?? '');
    j += 1;
  }
  return null;
}

export function readStatic(text: string): ReadTemplate | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed[0] === '`') {
    const read = readTemplate(trimmed, 0);
    if (!read || read.end !== trimmed.length) return null;
    return read;
  }
  if (trimmed[0] !== '"' && trimmed[0] !== "'") return null;
  const read = readQuoted(trimmed, 0);
  if (!read || read.end !== trimmed.length) return null;
  return { value: read.value, parts: [read.value], static: true, end: read.end };
}

function collectStaticStrings(text: string, out: Set<string>): void {
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const quoted = readQuoted(text, i);
      if (!quoted) return;
      addTokens(out, quoted.value);
      i = quoted.end;
      continue;
    }
    if (c === '`') {
      const template = readTemplate(text, i);
      if (!template) return;
      if (template.static) addTokens(out, template.value);
      i = template.end;
      continue;
    }
    i += 1;
  }
}

function collectMarkup(text: string, out: Set<string>): void {
  const attr = new RegExp(CLASS_ATTR);
  let match: RegExpExecArray | null;
  while ((match = attr.exec(text)) !== null) {
    const kind = match[1];
    const i = attr.lastIndex;
    const c = text[i];
    if (c === '"' || c === "'") {
      const quoted = readQuoted(text, i);
      if (!quoted) continue;
      if (isBoundAttr(kind)) collectStaticStrings(quoted.value, out);
      else addTokens(out, quoted.value);
      attr.lastIndex = quoted.end;
      continue;
    }
    if (c === '`') {
      const template = readTemplate(text, i);
      if (!template) continue;
      if (template.static) addTokens(out, template.value);
      attr.lastIndex = template.end;
      continue;
    }
    if (c !== '{') continue;
    const body = readBalanced(text, i, '{', '}');
    if (!body) continue;
    const inside = text.slice(i + 1, body.end - 1);
    if (kind === 'class:list') collectStaticStrings(inside, out);
    else {
      const one = readStatic(inside);
      if (one?.static) addTokens(out, one.value);
    }
    attr.lastIndex = body.end;
  }
}

function splitArgs(text: string): string[] {
  const args: string[] = [];
  let start = 0;
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const quoted = readQuoted(text, i);
      if (!quoted) break;
      i = quoted.end;
      continue;
    }
    if (c === '`') {
      const template = readTemplate(text, i);
      if (!template) break;
      i = template.end;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (c === ',' && depth === 0) {
      args.push(text.slice(start, i));
      start = i + 1;
    }
    i += 1;
  }
  args.push(text.slice(start));
  return args;
}

function collectClassListAdds(text: string, out: Set<string>): void {
  const add = new RegExp(CLASS_LIST_ADD);
  let match: RegExpExecArray | null;
  while ((match = add.exec(text)) !== null) {
    const open = add.lastIndex - 1;
    const body = readBalanced(text, open, '(', ')');
    if (!body) continue;
    for (const arg of splitArgs(text.slice(open + 1, body.end - 1))) {
      const one = readStatic(arg);
      if (one?.static) addTokens(out, one.value);
    }
    add.lastIndex = body.end;
  }
}

export function collectMarkupClasses(text: string, extension: string, out: Set<string>): void {
  if (MARKUP_EXTENSIONS.has(extension)) collectMarkup(text, out);
  if (SCRIPT_EXTENSIONS.has(extension)) collectClassListAdds(text, out);
}
