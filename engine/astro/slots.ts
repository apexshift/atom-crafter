import { skipStringOrComment, VOID_ELEMENTS } from './scan.ts';

export type RootTagResult =
  | { tag?: string; prop?: string; options?: string[] }
  | null;
function slotApiUses(source: string): Array<{ slot: string; varName: string | null; index: number }> {
  const text = withoutComments(source);
  const uses: Array<{ slot: string; varName: string | null; index: number }> = [];
  const re = /Astro\s*\.\s*slots\b(\s*\.\s*(?:render|has)\s*\()?/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    let depth = 1;
    let name = null;
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text.charAt(i);
      if (c === '"' || c === "'" || c === '`') {
        const close = text.indexOf(c, i + 1);
        const quoted = text.slice(i + 1, close === -1 ? text.length : close);
        if (name === null && /^[\w-]*$/.test(quoted)) name = quoted;
        if (close === -1) break;
        i = close;
        continue;
      }
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') {
        depth--;
        if (depth === 0) break;
      } else if (depth === 1 && c === ';') break;
    }
    const decl = text
      .slice(0, m.index)
      .match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?[^;\n]*$/);
    uses.push({
      slot: name || 'default',
      varName: decl && decl[1] !== undefined ? decl[1] : null,
      index: m.index,
    });
  }
  return uses;
}

function withoutComments(source: string): string {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const chars = [...source];
  const blank = (from: number, to: number): void => {
    for (let i = from; i < to && i < chars.length; i++) {
      if (chars[i] !== '\n') chars[i] = ' ';
    }
  };
  const end = fm ? fm[0].length : 0;
  for (let i = 0; i < end; i++) {
    const skipped = skipStringOrComment(source, i);
    if (skipped === i) continue;
    if (source.charAt(i) === '/') blank(i, skipped);
    i = skipped - 1;
  }
  for (const m of source.matchAll(/<!--[\s\S]*?-->/g)) blank(m.index, m.index + m[0].length);
  return chars.join('');
}

export function parseSlots(source: string): string[] {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const body = fm ? source.slice(fm[0].length) : source;
  const bodyOffset = fm ? fm[0].length : 0;
  const hits: Array<{ name: string; index: number }> = [];
  const re = /<slot\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const attrs = m[1] ?? '';
    const nameMatch = attrs.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/);
    hits.push({
      name: nameMatch ? nameMatch[1] ?? nameMatch[2] ?? 'default' : 'default',
      index: bodyOffset + m.index,
    });
  }
  for (const use of slotApiUses(source)) hits.push({ name: use.slot, index: use.index });
  hits.sort((a, b) => a.index - b.index);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    if (seen.has(hit.name)) continue;
    seen.add(hit.name);
    out.push(hit.name);
  }
  return out;
}

const TEXT_TAGS = new Set([
  'a', 'b', 'blockquote', 'button', 'caption', 'cite', 'code', 'dd', 'dt', 'em',
  'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'i', 'label', 'legend',
  'li', 'option', 'p', 'q', 'small', 'span', 'strong', 'summary', 'td', 'th',
  'title',
]);

function dynamicTagLiterals(frontmatter: string, name: string): string[] {
  const decl = frontmatter.match(
    new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*([^;\\n]+)`)
  );
  if (!decl || decl[1] === undefined) return [];
  const literals = [...decl[1].matchAll(/["'`]([A-Za-z][\w-]*)["'`]/g)]
    .map((m) => m[1])
    .filter((v): v is string => v !== undefined);
  if (literals.length) return literals;
  const ident = decl[1].trim().match(/^([A-Za-z_$][\w$]*)$/);
  if (!ident || ident[1] === undefined) return [];
  const viaDefault = frontmatter.match(
    new RegExp(`\\b${ident[1]}\\s*=\\s*["'\`]([A-Za-z][\\w-]*)["'\`]`)
  );
  return viaDefault && viaDefault[1] !== undefined ? [viaDefault[1]] : [];
}

export function rootTag(source: string): RootTagResult {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[0] : '';
  const body = fm ? source.slice(fm[0].length) : source;
  const re = /<(\/?)([A-Za-z][\w.-]*)\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)(\/?)>/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const closing = m[1] ?? '';
    const name = m[2];
    if (!name || closing) continue;
    const lower = name.toLowerCase();
    if (lower === 'fragment' || lower === 'slot' || lower === 'style' || lower === 'script') continue;
    if (!/^[A-Z]/.test(name)) return { tag: lower };
    const decl = frontmatter.match(
      new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*([^;\\n]+)`)
    );
    if (!decl || decl[1] === undefined) return null;
    const expr = decl[1].trim();
    const ident = expr.match(/^([A-Za-z_$][\w$]*)$/);
    if (ident && ident[1] !== undefined) {
      const prop = ident[1];
      const dflt = frontmatter.match(
        new RegExp(`\\b${prop}\\s*=\\s*["'\`]([A-Za-z][\\w-]*)["'\`]`)
      );
      const dfltTag = dflt?.[1];
      return dfltTag !== undefined ? { prop, tag: dfltTag.toLowerCase() } : { prop };
    }
    const lits = [...expr.matchAll(/["'`]([A-Za-z][\w-]*)["'`]/g)]
      .map((x) => x[1]?.toLowerCase())
      .filter((v): v is string => !!v);
    const onlyLit = lits[0];
    if (lits.length === 1 && onlyLit !== undefined) return { tag: onlyLit };
    if (lits.length > 1) return { options: lits };
    return null;
  }
  return null;
}

export function defaultSlotInline(source: string): boolean {
  const fm = source.match(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/);
  const frontmatter = fm ? fm[0] : '';
  const body = fm ? source.slice(fm[0].length) : source;
  const heldBy = new Set<string>();
  for (const u of slotApiUses(source)) {
    if (u.slot === 'default' && u.varName) heldBy.add(u.varName);
  }
  const stack: string[] = [];
  const re = /<(\/?)([A-Za-z][\w.-]*)\b((?:[^>"'{]|"[^"]*"|'[^']*'|\{[^}]*\})*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    const closing = m[1] ?? '';
    const tag = m[2];
    const attrs = m[3] ?? '';
    const selfClosing = m[4] ?? '';
    if (!tag) continue;
    const html = !closing && attrs.match(/\bset:html\s*=\s*\{\s*([A-Za-z_$][\w$]*)\s*\}/);
    const isSlot = tag.toLowerCase() === 'slot' && !closing && !/\bname\s*=/.test(attrs);
    const placeholder = isSlot || (html && html[1] !== undefined && heldBy.has(html[1]));
    if (placeholder) {
      const parent = isSlot || tag === 'Fragment' ? stack[stack.length - 1] : tag;
      if (!parent) return false;
      if (TEXT_TAGS.has(parent.toLowerCase())) return true;
      if (!/^[A-Z]/.test(parent)) return false;
      const options = dynamicTagLiterals(frontmatter, parent);
      return options.length > 0 && options.every((t) => TEXT_TAGS.has(t.toLowerCase()));
    }
    if (closing) {
      const at = stack.lastIndexOf(tag);
      if (at !== -1) stack.length = at;
    } else if (!selfClosing && !VOID_ELEMENTS.has(tag.toLowerCase())) {
      stack.push(tag);
    }
  }
  return false;
}

export function parseExtendsTag(source: string): string | null {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const frontmatter = fm ? fm[1] ?? '' : '';
  const m = frontmatter.match(
    /interface\s+Props\s+extends\s+(?:astroHTML\.JSX\.)?HTMLAttributes\s*<\s*['"](\w+)['"]\s*>/
  );
  return m && m[1] !== undefined ? m[1] : null;
}
