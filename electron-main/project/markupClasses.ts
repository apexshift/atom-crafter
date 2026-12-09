// Class names Add class offers. Markup and scripts under src/ and public/.
// A stylesheet class stays out of this list. project:classes keeps that name.

import fs from 'node:fs';
import path from 'node:path';

const MARKUP = new Set(['.astro', '.html', '.jsx', '.tsx', '.vue', '.svelte', '.mdx']);
const SCRIPT = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx', '.astro', '.vue', '.svelte']);

const ATTR = /\b(className|class:list|class)\s*=\s*/g;
const CLASS_LIST_ADD = /\bclassList\s*\.\s*add\s*\(/g;

type ReadString = { value: string; end: number };
type ReadTemplate = { value: string; static: boolean; end: number };

function isClassToken(token: string): boolean {
  return /^[A-Za-z0-9_-][A-Za-z0-9_:-]*$/.test(token) && /[A-Za-z0-9]/.test(token);
}

function addTokens(out: Set<string>, raw: string): void {
  for (const token of raw.split(/\s+/)) {
    if (isClassToken(token)) out.add(token);
  }
}

function readQuoted(text: string, i: number): ReadString | null {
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

function readBalanced(text: string, i: number, open: string, close: string): { end: number } | null {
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

function readTemplate(text: string, i: number): ReadTemplate | null {
  if (text[i] !== '`') return null;
  let value = '';
  let isStatic = true;
  let j = i + 1;
  while (j < text.length) {
    const c = text[j];
    if (c === '\\') {
      value += text[j + 1] ?? '';
      j += 2;
      continue;
    }
    if (c === '`') return { value, static: isStatic, end: j + 1 };
    if (c === '$' && text[j + 1] === '{') {
      isStatic = false;
      const inner = readBalanced(text, j + 1, '{', '}');
      if (!inner) return null;
      j = inner.end;
      continue;
    }
    value += c;
    j += 1;
  }
  return null;
}

function readStatic(text: string): ReadTemplate | null {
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
  return { value: read.value, static: true, end: read.end };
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
  ATTR.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR.exec(text)) !== null) {
    const kind = match[1];
    const i = ATTR.lastIndex;
    const c = text[i];
    if (c === '"' || c === "'") {
      const quoted = readQuoted(text, i);
      if (!quoted) continue;
      addTokens(out, quoted.value);
      ATTR.lastIndex = quoted.end;
      continue;
    }
    if (c === '`') {
      const template = readTemplate(text, i);
      if (!template) continue;
      if (template.static) addTokens(out, template.value);
      ATTR.lastIndex = template.end;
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
    ATTR.lastIndex = body.end;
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
  CLASS_LIST_ADD.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CLASS_LIST_ADD.exec(text)) !== null) {
    const open = CLASS_LIST_ADD.lastIndex - 1;
    const body = readBalanced(text, open, '(', ')');
    if (!body) continue;
    for (const arg of splitArgs(text.slice(open + 1, body.end - 1))) {
      const one = readStatic(arg);
      if (one?.static) addTokens(out, one.value);
    }
    CLASS_LIST_ADD.lastIndex = body.end;
  }
}

function walk(dir: string, onFile: (file: string) => void): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, onFile);
    else if (entry.isFile()) onFile(full);
  }
}

/** Class names written in markup and scripts under `src/` and `public/`. */
export function readMarkupClasses(root: string): string[] {
  const out = new Set<string>();
  for (const dir of ['src', 'public']) {
    walk(path.join(root, dir), (file) => {
      const ext = path.extname(file).toLowerCase();
      const markup = MARKUP.has(ext);
      const script = SCRIPT.has(ext);
      if (!markup && !script) return;
      let text: string;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch {
        return;
      }
      if (markup) collectMarkup(text, out);
      if (script) collectClassListAdds(text, out);
    });
  }
  return [...out].sort();
}
