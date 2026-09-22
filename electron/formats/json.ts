// Editing JSON without reformatting it.
//
// The obvious way — parse, change, JSON.stringify — rewrites the whole file:
// every line becomes a candidate for the diff, arrays that were written on one
// line get exploded, and a key nobody touched moves. In a repo that is
// Prettier-formatted and reviewed by humans, that turns a one-word content edit
// into a forty-line diff and hides what actually changed.
//
// So the file is parsed into spans instead, and only the span of the value that
// changed is replaced. Everything else — key order, indentation, blank lines,
// the `$schema` key Astro ignores but the editor must keep — is untouched
// because it is never rewritten.

const WS = /\s/;

export interface JsonEdit {
  path: Array<string | number>;
  value: unknown;
  rename?: string;
}

interface Span {
  start: number;
  end: number;
}

interface ScalarNode extends Span {
  type: 'scalar';
}

interface ObjectMember extends Span {
  key: string;
  keyStart: number;
  keyEnd: number;
  value: JsonNode;
}

interface ObjectNode extends Span {
  type: 'object';
  members: ObjectMember[];
}

interface ArrayNode extends Span {
  type: 'array';
  items: JsonNode[];
}

type JsonNode = ScalarNode | ObjectNode | ArrayNode;

interface LocatedMember {
  key: string | number;
  keyStart?: number;
  keyEnd?: number;
  start: number;
  end: number;
  value: JsonNode;
}

interface LocateResult {
  parent: JsonNode | null;
  key: string | number | null;
  member: LocatedMember | null;
}

interface InsertionSpot {
  at: number;
  before: string;
  after: string;
  inner: string;
}

// Where every value in the document starts and ends.
//   object → { type, start, end, members: [{ key, keyStart, keyEnd, start, end, value }] }
//   array  → { type, start, end, items: [node] }
//   other  → { type: 'scalar', start, end }
export function parse(text: string): JsonNode {
  let i = 0;

  const fail = (message: string): never => {
    const line = text.slice(0, i).split('\n').length;
    throw new Error(`${message} (line ${line})`);
  };

  const skip = (): void => {
    while (i < text.length) {
      const ch = text[i];
      if (ch === undefined || !WS.test(ch)) break;
      i++;
    }
  };

  const string = (): Span => {
    const start = i;
    i++; // opening quote
    while (i < text.length) {
      if (text[i] === '\\') i += 2;
      else if (text[i] === '"') {
        i++;
        return { start, end: i };
      } else i++;
    }
    return fail('Unterminated string');
  };

  const value = (): JsonNode => {
    skip();
    const start = i;
    const ch = text[i];
    if (ch === '{') {
      i++;
      const members: ObjectMember[] = [];
      skip();
      if (text[i] === '}') return { type: 'object', start, end: ++i, members };
      for (;;) {
        skip();
        if (text[i] !== '"') return fail('Expected a key');
        const keySpan = string();
        const keyParsed: unknown = JSON.parse(text.slice(keySpan.start, keySpan.end));
        const key = typeof keyParsed === 'string' ? keyParsed : String(keyParsed);
        skip();
        if (text[i] !== ':') return fail('Expected ":"');
        i++;
        const v = value();
        members.push({
          key,
          keyStart: keySpan.start,
          keyEnd: keySpan.end,
          start: keySpan.start,
          end: v.end,
          value: v,
        });
        skip();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === '}') return { type: 'object', start, end: ++i, members };
        return fail('Expected "," or "}"');
      }
    }
    if (ch === '[') {
      i++;
      const items: JsonNode[] = [];
      skip();
      if (text[i] === ']') return { type: 'array', start, end: ++i, items };
      for (;;) {
        items.push(value());
        skip();
        if (text[i] === ',') {
          i++;
          continue;
        }
        if (text[i] === ']') return { type: 'array', start, end: ++i, items };
        return fail('Expected "," or "]"');
      }
    }
    if (ch === '"') {
      const s = string();
      return { type: 'scalar', start: s.start, end: s.end };
    }
    while (i < text.length) {
      const cur = text[i];
      if (cur === undefined || WS.test(cur) || ',}]'.includes(cur)) break;
      i++;
    }
    if (i === start) return fail('Expected a value');
    return { type: 'scalar', start, end: i };
  };

  const root = value();
  skip();
  return root;
}

export const parseData = (text: string): unknown => {
  const data: unknown = JSON.parse(text);
  return data;
};

// The indentation of the line a position sits on, so an inserted or replaced
// value lines up with what is around it.
function indentAt(text: string, pos: number): string {
  const lineStart = text.lastIndexOf('\n', pos - 1) + 1;
  const m = text.slice(lineStart, pos).match(/^[ \t]*/);
  return m ? m[0] : '';
}

// One indent level, as the file writes it.
export function indentUnit(text: string): string {
  const m = text.match(/\n([ \t]+)\S/);
  if (!m) return '  ';
  const indent = m[1];
  if (indent === undefined) return '  ';
  return indent[0] === '\t' ? '\t' : indent;
}

// A value, printed the way the surrounding file would have printed it.
function print(value: unknown, baseIndent: string, unit: string): string {
  const body = JSON.stringify(value, null, unit);
  if (body === undefined) return 'null';
  return body.split('\n').join(`\n${baseIndent}`);
}

function childAt(node: JsonNode | null | undefined, key: string | number): LocatedMember | null {
  if (!node) return null;
  if (node.type === 'object') {
    const found = node.members.find((m) => m.key === String(key));
    return found || null;
  }
  if (node.type === 'array') {
    const item = node.items[Number(key)];
    return item ? { key: Number(key), start: item.start, end: item.end, value: item } : null;
  }
  return null;
}

// The member a path names, plus the container it lives in — which is what an
// insert needs when the member is not there yet.
function locate(root: JsonNode, path: Array<string | number>): LocateResult | null {
  let node: JsonNode = root;
  for (let d = 0; d < path.length; d++) {
    const pathKey = path[d];
    if (pathKey === undefined) return null;
    const member = childAt(node, pathKey);
    if (!member) {
      return d === path.length - 1 ? { parent: node, key: pathKey, member: null } : null;
    }
    if (d === path.length - 1) return { parent: node, key: pathKey, member };
    node = member.value;
  }
  return {
    parent: null,
    key: null,
    member: { start: node.start, end: node.end, value: node, key: '' },
  };
}

// Where a new member goes, and what has to be written around it: after the last
// one (with a comma), or on its own line inside an empty container.
function insertion(text: string, container: ObjectNode | ArrayNode, unit: string): InsertionSpot {
  const parts = container.type === 'object' ? container.members : container.items;
  const openIndent = indentAt(text, container.start);
  const inner = openIndent + unit;
  if (!parts.length) {
    // `{}` or `[]` — open it up rather than writing on one line, which is what
    // the rest of the file looks like.
    return { at: container.start + 1, before: `\n${inner}`, after: `\n${openIndent}`, inner };
  }
  const last = parts[parts.length - 1];
  if (!last) {
    return { at: container.start + 1, before: `\n${inner}`, after: `\n${openIndent}`, inner };
  }
  const lastIndent = indentAt(text, last.start);
  return { at: last.end, before: `,\n${lastIndent}`, after: '', inner: lastIndent };
}

export const DELETE = Symbol('delete');

/**
 * Applies edits to JSON source text, changing only the spans that changed.
 * Each edit is { path: [key | index, ...], value } — `DELETE` as the value
 * removes the member. Paths that name something inside a value that does not
 * exist yet create the intermediate objects.
 */
export function applyEdits(text: string, edits: JsonEdit[]): string {
  const unit = indentUnit(text);
  let out = text;

  for (const edit of edits) {
    const root = parse(out);
    const path = edit.path;

    // Renaming a key is not the same as removing one and adding another: the
    // record keeps its place in the file, and its value is never rewritten.
    if (edit.rename !== undefined) {
      const found = locate(root, path);
      if (found?.member?.keyEnd != null && found.member.keyStart != null) {
        out =
          out.slice(0, found.member.keyStart) +
          JSON.stringify(String(edit.rename)) +
          out.slice(found.member.keyEnd);
      }
      continue;
    }
    if (!path.length) {
      out = print(edit.value, '', unit) + (out.endsWith('\n') ? '\n' : '');
      continue;
    }

    // Walk as far as the document goes; anything missing below that is written
    // as one nested value rather than a series of empty containers.
    let node: JsonNode = root;
    let depth = 0;
    while (depth < path.length - 1) {
      const pathKey = path[depth];
      if (pathKey === undefined) break;
      const member = childAt(node, pathKey);
      if (!member) break;
      node = member.value;
      depth++;
    }

    const remaining = path.slice(depth);
    const remainingKey = remaining[0];
    if (remainingKey === undefined) continue;
    const target = childAt(node, remainingKey);

    if (edit.value === DELETE) {
      if (remaining.length > 1 || !target) continue; // nothing to remove
      if (node.type === 'scalar') continue;
      out = removeMember(out, node, target);
      continue;
    }

    // Everything below the deepest existing container, wrapped up.
    let value: unknown = edit.value;
    for (let d = path.length - 1; d > depth; d--) {
      const pathKey = path[d];
      if (pathKey === undefined) continue;
      value = typeof pathKey === 'number' ? [value] : { [pathKey]: value };
    }

    if (remaining.length === 1 && target) {
      const baseIndent = indentAt(out, target.value.start);
      out = out.slice(0, target.value.start) + print(value, baseIndent, unit) + out.slice(target.value.end);
      continue;
    }

    if (node.type === 'scalar') continue;
    const spot = insertion(out, node, unit);
    const written =
      node.type === 'object'
        ? `${JSON.stringify(String(remainingKey))}: ${print(value, spot.inner, unit)}`
        : print(value, spot.inner, unit);
    out = out.slice(0, spot.at) + spot.before + written + spot.after + out.slice(spot.at);
  }

  return out;
}

// Removing a member takes its separator with it — the comma before it when it
// is last, the one after it otherwise — so the file stays valid JSON and the
// diff stays limited to those lines.
function removeMember(text: string, container: ObjectNode | ArrayNode, member: LocatedMember): string {
  const parts = container.type === 'object' ? container.members : container.items;
  const index = parts.findIndex((p) => p.start === member.start);
  const only = parts.length === 1;
  let from = member.start;
  let to = member.end;

  if (only) {
    // Leave the container empty, on one line.
    from = container.start + 1;
    to = container.end - 1;
    return text.slice(0, from) + text.slice(to);
  }
  if (index === parts.length - 1) {
    const prev = parts[index - 1];
    if (!prev) return text;
    from = prev.end; // the comma and newline before it go too
  } else {
    const next = parts[index + 1];
    if (!next) return text;
    to = next.start; // as does the comma, newline and indent after
  }
  return text.slice(0, from) + text.slice(to);
}
