interface NdjsonLine {
  index: number;
  line: string;
  record: unknown;
  error?: boolean;
  removed?: boolean;
}

export interface NdjsonEdit {
  path: Array<string | number>;
  value: unknown;
}

const parseLines = (text: string): NdjsonLine[] =>
  text.split('\n').map((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//')) return { index, line, record: null };
    try {
      const record: unknown = JSON.parse(trimmed);
      return { index, line, record };
    } catch {
      return { index, line, record: null, error: true };
    }
  });

export const parseData = (text: string): unknown[] =>
  parseLines(text).filter((l) => l.record).map((l) => l.record);

export const DELETE = Symbol('delete');

const setIn = (target: unknown, path: Array<string | number>, value: unknown): unknown => {
  if (!path.length) return value;
  const key = path[0];
  if (key === undefined) return value;
  const rest = path.slice(1);
  const isIndex = typeof key === 'number';

  const next: unknown = target == null ? (isIndex ? [] : {}) : target;

  if (rest.length === 0) {
    if (value === DELETE) {
      if (Array.isArray(next)) next.splice(Number(key), 1);
      else if (next !== null && typeof next === 'object') Reflect.deleteProperty(next, key);
      return next;
    }
    if (Array.isArray(next)) next[Number(key)] = value;
    else if (next !== null && typeof next === 'object') Reflect.set(next, key, value);
    return next;
  }
  if (Array.isArray(next)) {
    next[Number(key)] = setIn(next[Number(key)], rest, value);
  } else if (next !== null && typeof next === 'object') {
    Reflect.set(next, key, setIn(Reflect.get(next, key), rest, value));
  }
  return next;
};

export function applyEdits(text: string, edits: NdjsonEdit[]): string {
  if (!edits.length) return text;
  const lines = parseLines(text);
  const records = lines.filter((l) => l.record);
  const touched = new Set<number>();

  for (const { path, value } of edits) {
    const recordIndex = path[0];
    if (recordIndex === undefined) continue;
    const entry = records[Number(recordIndex)];
    if (!entry) continue;
    if (path.length === 1 && value === DELETE) {
      entry.removed = true;
      touched.add(entry.index);
      continue;
    }
    entry.record = setIn(entry.record, path.slice(1), value);
    touched.add(entry.index);
  }

  return lines
    .filter((l) => !l.removed)
    .map((l) => (touched.has(l.index) ? JSON.stringify(l.record) : l.line))
    .join('\n');
}
