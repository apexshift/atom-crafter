import { findMatchingBrace, skipStringOrComment } from './scan.ts';

export type NumberRule = {
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  integer?: boolean | undefined;
  minExclusive?: boolean | undefined;
  maxExclusive?: boolean | undefined;
};

export type NormalizedType = {
  type: string;
  options?: string[] | undefined;
  element?: NormalizedType | undefined;
  value?: string | undefined;
  numeric?: boolean | undefined;
};

export type PropSchemaEntry = {
  name: string;
  type: string;
  optional?: boolean;
  default?: unknown;
  doc?: string;
  normalized?: NormalizedType;
  when?: unknown;
  [key: string]: unknown;
};

function splitTypeTop(expr: string, op: string): string[] {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const skipped = skipStringOrComment(expr, i);
    if (skipped !== i) {
      i = skipped - 1;
      continue;
    }
    const c = expr.charAt(i);
    if ('([{<'.includes(c)) depth++;
    else if (')]}>'.includes(c)) depth--;
    else if (c === op && depth === 0) {
      out.push(expr.slice(start, i));
      start = i + 1;
    }
  }
  out.push(expr.slice(start));
  return out.map((x) => x.trim()).filter(Boolean);
}

function explodeMembers(block: string): string {
  return splitTypeTop(block, ';').join('\n');
}

function statedDefault(doc: string): { value?: unknown; when?: unknown; hint?: string } {
  if (!doc) return {};
  const stated =
    doc.match(/defaults?\s*(?:to|:)\s*\`([^\`]+)\`/i) ||
    doc.match(/defaults?\s*(?:to|:)\s*([^\`.,;]+)/i);
  if (!stated) return {};
  const clause =
    (doc.match(/defaults?\s*(?:to|:)\s*((?:`[^`]*`|[^.])+)/i) || [])[1] || '';
  const named = clause.match(/`[^`]+`/g) || [];
  const conditional =
    named.length > 1 ||
    (/\bor\b/i.test(clause) &&
      /\b(?:for|when|if|on|while|unless|with|without|depending)\b/i.test(clause));
  if (conditional) {
    const hint = clause
      .replace(/`/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*passthrough\s*/i, ' ')
      .trim();
    const rule =
      clause.match(
        /^\s*`([^`]+)`.*?\bor\b\s*`([^`]+)`\s*(?:when|while|if)\s+([A-Za-z_$][\w$]*)\s+(?:is|=|===)\s*`?([^`\s.,]+)`?/i
      ) ||
      clause.match(
        /^\s*`([^`]+)`.*?\bor\b\s*`([^`]+)`\s*(?:when|while|if)\s+([A-Za-z_$][\w$]*)\s*$/i
      );
    if (rule) {
      return {
        hint,
        when: {
          prop: rule[3],
          is: rule[4] === undefined ? 'true' : String(rule[4]),
          then: rule[2],
          otherwise: rule[1],
        },
      };
    }
    return hint ? { hint } : {};
  }
  const text = (stated[1] ?? '').trim().replace(/^["']|["']$/g, '');
  if (text && text.length <= 24 && !/\s(the|a|an|whatever|sensible)\s/i.test(` ${text} `)) {
    return { value: /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : text };
  }
  return {};
}

export function parsePropSchema(source: string, prelude: string = ''): PropSchemaEntry[] {
  const fm = source.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const frontmatter = (prelude ? prelude + '\n' : '') + (fm ? fm[1] : '');
  const schema = new Map();
  const aliases = new Map();
  const declRe = /(?:^|\n)\s*(?:export\s+)?(type|interface)\s+([A-Za-z_$][\w$]*)\s*/g;
  let dm;
  while ((dm = declRe.exec(frontmatter)) !== null) {
    const after = declRe.lastIndex;
    let body;
    if (dm[1] === 'interface') {
      const open = frontmatter.indexOf('{', after);
      if (open === -1) continue;
      const close = findMatchingBrace(frontmatter, open);
      if (close === -1) continue;
      const heritage = frontmatter.slice(after, open).replace(/^\s*extends\s+/, '');
      body = `${heritage} ${frontmatter.slice(open, close + 1)}`;
    } else {
      const eq = frontmatter.indexOf('=', after);
      if (eq === -1) continue;
      let i = eq + 1;
      let depth = 0;
      for (; i < frontmatter.length; i++) {
        const skipped = skipStringOrComment(frontmatter, i);
        if (skipped !== i) {
          i = skipped - 1;
          continue;
        }
        const c = frontmatter.charAt(i);
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        else if (c === ';' && depth === 0) break;
      }
      body = frontmatter.slice(eq + 1, i);
    }
    aliases.set(dm[2], body.trim());
  }
  const expandAlias = (part: string, seen: Set<string> = new Set()): string[] => {
    const body = aliases.get(part);
    if (!body || seen.has(part) || /[{}]/.test(body)) return [part];
    seen.add(part);
    return splitTypeTop(body, '|').flatMap((p) => expandAlias(p.trim(), seen));
  };
  const asType = frontmatter.match(/Astro\.props\s+as\s+([A-Za-z_$][\w$]*)/);
  const propsDecl = frontmatter.match(
    /(?:export\s+)?(?:interface|type)\s+Props\b\s*(?:extends\s+([^{=]+))?(?:=)?\s*([\s\S]*?)(?=\n(?:export\s+)?(?:type|interface|const|let|function|\/\/|\/\*)|\n---|$)/
  );
  const memberBlocks = (expr: string | null | undefined, seen: Set<string> = new Set(), out: string[] = []): string[] => {
    if (!expr || seen.size > 12) return out;
    let i = 0;
    while (i < expr.length) {
      if (expr.charAt(i) === '{') {
        const close = findMatchingBrace(expr, i);
        if (close === -1) break;
        out.push(expr.slice(i + 1, close));
        i = close + 1;
        continue;
      }
      const id = /^[A-Za-z_$][\w$]*/.exec(expr.slice(i));
      if (id) {
        if (aliases.has(id[0]) && !seen.has(id[0])) {
          seen.add(id[0]);
          memberBlocks(aliases.get(id[0]), seen, out);
        }
        i += id[0].length;
        continue;
      }
      i++;
    }
    return out;
  };
  const blocks: string[] = [];
  if (propsDecl) {
    if (propsDecl[1]) memberBlocks(propsDecl[1], new Set(), blocks);
    memberBlocks(propsDecl[2], new Set(), blocks);
  }
  if (asType && aliases.has(asType[1])) memberBlocks(aliases.get(asType[1]), new Set(), blocks);
  const unionTables: string[][] = [];
  const collectUnions = (expr: string | null | undefined, seen: Set<string> = new Set()): void => {
    if (!expr) return;
    for (const part of splitTypeTop(expr, '&')) {
      const inner = part.replace(/;\s*$/, '').replace(/^\(([\s\S]*)\)$/, '$1');
      const arms = splitTypeTop(inner, '|');
      if (arms.length >= 2) {
        const branches = arms.map((a) => memberBlocks(a, new Set(), []));
        if (branches.every((b) => b.length)) {
          unionTables.push(branches.map((blocks) => blocks.join('\n')));
          continue;
        }
      }
      const id = inner.match(/^[A-Za-z_$][\w$]*$/);
      if (id && aliases.has(id[0]) && !seen.has(id[0])) {
        seen.add(id[0]);
        collectUnions(aliases.get(id[0]), seen);
      }
    }
  };
  collectUnions(propsDecl && propsDecl[2]);
  collectUnions(asType && aliases.get(asType[1]));
  const memberEntries = (block: string): Map<string, string> => {
    const out = new Map();
    for (const line of explodeMembers(block).split('\n')) {
      const text = line.trim().replace(/[;,]\s*$/, '');
      const m = text.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*([\s\S]+)$/);
      if (m && m[1] !== undefined && m[2] !== undefined) out.set(m[1], m[2].trim());
    }
    for (const raw of splitTypeTop(block, ';')) {
      const flat = raw
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/\/\/[^\n]*/g, ' ')
        .replace(/[{}]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!flat.includes('\n') && out.size && !/\|/.test(flat)) continue;
      const m = flat.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*(.+?),?$/);
      if (m && m[1] !== undefined && m[2] !== undefined && !out.has(m[1])) out.set(m[1], m[2].trim());
    }
    return out;
  };
  const unions = [];
  const memberDocs = (block: string): Map<string, string> => {
    const out = new Map();
    let doc = [];
    let inBlock = false;
    for (const raw of explodeMembers(block).split('\n')) {
      const line = raw.trim();
      if (inBlock) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line : line.slice(0, end)).replace(/^\*+\s?/, ''));
        if (end !== -1) inBlock = false;
        continue;
      }
      if (line.startsWith('/*')) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line.slice(2) : line.slice(2, end)).replace(/^\*+\s?/, ''));
        inBlock = end === -1;
        continue;
      }
      if (line.startsWith('//')) {
        doc.push(line.slice(2).trim());
        continue;
      }
      if (!line) {
        doc = [];
        continue;
      }
      const m = line.match(/^(?:readonly\s+)?([\w$]+)\??\s*:\s*([^;\n]+?)[;,]?\s*$/);
      if (m) {
        const text = doc.join(' ').replace(/\s+/g, ' ').trim();
        if (text) out.set(m[1], text);
        doc = [];
      }
    }
    return out;
  };
  for (const branchBlocks of unionTables) {
    const maps = branchBlocks.map(memberEntries);
    const docMaps = branchBlocks.map(memberDocs);
    const names = new Set(maps.flatMap((m) => [...m.keys()]));
    const branches = maps.map((m: Map<string, string>, at: number) => {
      const forbids: string[] = [];
      const pins: Record<string, string[]> = {};
      const defaults: Record<string, unknown> = {};
      const rules: Record<string, unknown> = {};
      const docs: Record<string, string> = {};
      const docMap = docMaps[at] ?? new Map<string, string>();
      for (const [name, doc] of docMap) {
        docs[name] = doc;
        const said = statedDefault(doc);
        if (said && typeof said === 'object' && 'value' in said && said.value !== undefined) defaults[name] = said.value;
        if (said && typeof said === 'object' && 'when' in said && said.when) rules[name] = said.when;
      }
      for (const name of names) {
        const t = m.get(name);
        if (!t) continue;
        if (t === 'never') {
          forbids.push(name);
          continue;
        }
        const parts = splitTypeTop(t, '|')
          .flatMap((x: string) => expandAlias(x.trim()))
          .map((x: string) => x.trim())
          .filter((x: string) => x && x !== 'undefined' && x !== 'null');
        const isLiteral = (x: string): boolean =>
          /^(['"`]).*\1$/.test(x) || /^(true|false|-?\d+(\.\d+)?)$/.test(x);
        if (parts.length && parts.every(isLiteral)) {
          pins[name] = parts.map((x) => (/^['"`]/.test(x) ? x.slice(1, -1) : x));
        }
      }
      return { forbids, pins, defaults, rules, docs };
    });
    if (
      branches.some(
        (b) =>
          b.forbids.length ||
          Object.keys(b.pins).length ||
          Object.keys(b.defaults).length ||
          Object.keys(b.rules).length
      )
    ) {
      unions.push({ names: [...names], branches });
    }
  }
  const sharedDoc = new Map();
  {
    const perName = new Map();
    for (const u of unions) {
      for (const b of u.branches) {
        for (const [name, doc] of Object.entries(b.docs || {})) {
          if (!perName.has(name)) perName.set(name, new Set());
          perName.get(name).add(doc);
        }
      }
    }
    for (const [name, docs] of perName) {
      if (docs.size < 2) continue;
      const all = [...docs];
      let i = 0;
      while (i < all[0].length && all.every((d) => d[i] === all[0][i])) i++;
      const cut = all[0].slice(0, i).lastIndexOf('.');
      const common = cut === -1 ? '' : all[0].slice(0, cut + 1).trim();
      if (common) sharedDoc.set(name, common);
    }
  }
  const rawTypes = new Map();
  const noted = new Map();
  for (const block of blocks) {
    const entryRe = /^\s*(?:readonly\s+)?([\w$]+)(\?)?\s*:\s*([\s\S]+?)[;,]?\s*$/;
    let doc = [];
    let inBlock = false;
    const lines = explodeMembers(block).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = (lines[i] ?? '').trim();
      if (inBlock) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line : line.slice(0, end)).replace(/^\*+\s?/, ''));
        if (end !== -1) inBlock = false;
        continue;
      }
      if (line.startsWith('/*')) {
        const end = line.indexOf('*/');
        doc.push((end === -1 ? line.slice(2) : line.slice(2, end)).replace(/^\*+\s?/, ''));
        inBlock = end === -1;
        continue;
      }
      if (line.startsWith('//')) {
        doc.push(line.slice(2).trim());
        continue;
      }
      if (!line) {
        doc = [];
        continue;
      }
      let m = line.match(entryRe);
      if (!m && /^(?:readonly\s+)?[\w$]+\??\s*:\s*$/.test(line)) {
        const rest = [];
        while (i + 1 < lines.length) {
          const next = (lines[i + 1] ?? '').trim();
          if (!next || next.startsWith('/*') || next.startsWith('//')) break;
          if (entryRe.test(next) || /^(?:readonly\s+)?[\w$]+\??\s*:\s*$/.test(next)) break;
          rest.push(next);
          i += 1;
        }
        if (rest.length) {
          m = (line + ' ' + rest.join(' ')).replace(/\s+/g, ' ').match(
            /^(?:readonly\s+)?([\w$]+)(\?)?\s*:\s*(.+?)[;,]?\s*$/
          );
        }
      }
      if (!m) {
        doc = [];
        continue;
      }
      const name = m[1];
      if (name === undefined || m[3] === undefined) continue;
      let typeStr: string = m[3].trim();
      if (aliases.has(typeStr)) typeStr = aliases.get(typeStr) ?? typeStr;
      if (typeStr === 'never') {
        if (!rawTypes.has(name)) rawTypes.set(name, { parts: [], optional: false });
      } else {
        if (!rawTypes.has(name)) rawTypes.set(name, { parts: [], optional: false });
        const rec = rawTypes.get(name);
        for (const part of typeStr.split('|').map((x) => x.trim()).filter(Boolean)) {
          for (const piece of expandAlias(part)) {
            if (piece !== 'never' && !rec.parts.includes(piece)) rec.parts.push(piece);
          }
        }
        if (m[2]) rec.optional = true;
      }
      const text = doc.join(' ').replace(/\s+/g, ' ').trim();
      if (text && !noted.has(name)) noted.set(name, text);
      doc = [];
    }
  }
  for (const [name, rec] of rawTypes) {
    const { type, options, numeric } = normalizeType(rec.parts.join(' | '));
    schema.set(name, {
      name,
      type,
      options,
      numeric,
      optional: rec.optional,
      default: undefined,
      doc: sharedDoc.get(name) ?? noted.get(name),
      ...(type === 'number' ? numberRules(noted.get(name)) : {}),
      unions: unions.length ? unions : undefined,
    });
  }
  const destructure = frontmatter.match(/(?:const|let)\s*\{([\s\S]*?)\}\s*=\s*Astro\.props/);
  const destructureBody = destructure?.[1];
  if (destructureBody !== undefined) {
    const cleanedDestructure = destructureBody
      .replace(/\.\.\.\s*\w+/g, '')
      .replace(/(\w+)\s*:\s*\w+/g, '$1');
    const entryRe =
      /(\w+)(?:\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\{[^{}]*\}|\[[^\][]*\]|[^,\n}]+))?/g;
    let m;
    while ((m = entryRe.exec(cleanedDestructure)) !== null) {
      if (!m[1]) continue;
      const existing = schema.get(m[1]) || {
        name: m[1],
        type: 'other',
        optional: true,
        default: undefined,
      };
      if (m[2] !== undefined) {
        let def = m[2].trim();
        if (/^["'`]/.test(def)) {
          existing.default = def.slice(1, -1);
          if (existing.type === 'other') existing.type = 'string';
        } else if (/^(true|false)$/.test(def)) {
          existing.default = def === 'true';
          if (existing.type === 'other') existing.type = 'boolean';
        } else if (/^-?\d+(\.\d+)?$/.test(def)) {
          existing.default = Number(def);
          if (existing.type === 'other') existing.type = 'number';
        } else {
          existing.default = def;
          existing.defaultExpr = true;
          if (existing.type === 'other' && /^\{/.test(def)) existing.type = 'attrs';
        }
        existing.optional = true;
      }
      schema.set(m[1], existing);
    }
  }
  const splitFallback = new Set();
  for (const u of unions) {
    for (const name of u.names) {
      const seen = new Set();
      for (const b of u.branches) {
        if (b.defaults?.[name] !== undefined) seen.add(b.defaults[name]);
        if (b.rules?.[name]) seen.add(`rule:${name}`);
      }
      if (seen.size > 1) splitFallback.add(name);
    }
  }
  for (const field of schema.values()) {
    if (field.default !== undefined) continue;
    const nullish = frontmatter.match(
      new RegExp(
        `(?:const|let)\\s+${field.name}\\s*=\\s*[\\w.]+\\s*\\?\\?\\s*("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`[^\`]*\`|true|false|-?\\d+(?:\\.\\d+)?)`
      )
    );
    if (nullish) {
      const lit = nullish[1];
      if (lit === undefined) continue;
      field.default = /^["'\`]/.test(lit)
        ? lit.slice(1, -1)
        : /^(true|false)$/.test(lit)
          ? lit === 'true'
          : Number(lit);
      continue;
    }
    if (splitFallback.has(field.name)) continue;
    const said = statedDefault(field.doc ?? '');
    if (said.value !== undefined) {
      field.default = said.value;
      continue;
    }
    if (said.hint) {
      field.hint = said.hint;
      continue;
    }
    const phrase =
      field.doc &&
      field.doc.match(
        /\b(?:is|are)\s+(inferred|automatic|calculated)\b|\b(inferred|automatic)\s+from\b|\b([A-Z][\w ]{0,24}?picks[\w ]{0,20}?)\s+by default\b|\bdefaults?\s*(?:to|:)\s*([^.]+)/i
      );
    if (phrase) {
      const text = (phrase[1] || phrase[2] || phrase[3] || phrase[4] || '')
        .replace(/`/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (text && text.length <= 48) field.hint = text;
    }
  }
  return [...schema.values()];
}

const NUMBER_RE = String.raw`-?\d+(?:\.\d+)?`;
export function numberRules(doc: string): NumberRule {
  if (!doc) return {};
  const rules: NumberRule = {};
  const tag = (name: string): number | undefined => {
    const m = doc.match(new RegExp(`@${name}\\s+(${NUMBER_RE})`, 'i'));
    return m && m[1] !== undefined ? parseFloat(m[1]) : undefined;
  };
  const min = tag('min');
  const max = tag('max');
  const step = tag('step');
  if (min !== undefined) rules.min = min;
  if (max !== undefined) rules.max = max;
  if (step !== undefined) rules.step = step;
  if (/@(?:int|integer)\b/i.test(doc) && rules.step === undefined) rules.step = 1;
  let prose = doc.replace(/@\w+\s+-?[\d.]+/g, ' ');
  const take = (re: RegExp, apply: (...nums: number[]) => void): void => {
    const m = prose.match(re);
    if (!m) return;
    apply(...m.slice(1).map((x) => parseFloat(x ?? '')));
    prose = prose.replace(m[0], ' ');
  };
  take(new RegExp(`between\\s+(${NUMBER_RE})\\s+and\\s+(${NUMBER_RE})`, 'i'), (a, b) => {
    if (rules.min === undefined) rules.min = a;
    if (rules.max === undefined) rules.max = b;
  });
  take(
    new RegExp(`(?:no more than|not more than|at most|maximum(?: of)?|up to)\\s+(${NUMBER_RE})`, 'i'),
    (n) => { if (rules.max === undefined) rules.max = n; }
  );
  take(
    new RegExp(`(?:no less than|not less than|at least|minimum(?: of)?)\\s+(${NUMBER_RE})`, 'i'),
    (n) => { if (rules.min === undefined) rules.min = n; }
  );
  take(new RegExp(`(?:greater than|more than|above)\\s+(${NUMBER_RE})`, 'i'), (n) => {
    if (rules.min !== undefined) return;
    rules.min = n;
    rules.minExclusive = true;
  });
  take(new RegExp(`(?:less than|below|under)\\s+(${NUMBER_RE})`, 'i'), (n) => {
    if (rules.max !== undefined) return;
    rules.max = n;
    rules.maxExclusive = true;
  });
  if (rules.step === undefined && /\b(whole numbers?|integers?|no decimals?)\b/i.test(prose)) {
    rules.step = 1;
  }
  return rules;
}

function normalizeType(t: string): NormalizedType {
  const parts = t.split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) {
    const literals = parts.filter((p) => /^(['"`]).*\1$/.test(p));
    const rest = parts.filter((p) => !/^(['"`]).*\1$/.test(p));
    if (literals.length >= 2 && rest.every((p) => p === 'undefined' || p === 'null')) {
      return { type: 'enum', options: literals.map((p) => p.slice(1, -1)) };
    }
    const nums = parts.filter((p) => /^-?\d+(?:\.\d+)?$/.test(p));
    const notNums = parts.filter((p) => !/^-?\d+(?:\.\d+)?$/.test(p));
    if (nums.length >= 2 && notNums.every((p) => p === 'undefined' || p === 'null')) {
      return { type: 'enum', numeric: true, options: nums };
    }
  }
  const arrayish = /\[\s*\]\s*$/.test(t) || /^Array\s*</.test(t) || /^\[[\s\S]*\]$/.test(t);
  if (/^(HTMLAttributes\b|astroHTML\.|Record\s*<)/.test(t) && !arrayish) return { type: 'attrs' };
  if (arrayish || /^\{[\s\S]*\}$/.test(t)) return { type: 'code' };
  if (/^string\b/.test(t)) return { type: 'string' };
  if (/^number\b/.test(t)) return { type: 'number' };
  if (/^boolean\b/.test(t)) return { type: 'boolean' };
  if (/^(['"`]).*\1$/.test(t)) return { type: 'string' };
  if (/^(HTMLAttributes\b|astroHTML\.|Record\s*<)/.test(t)) return { type: 'attrs' };
  return { type: 'other' };
}
