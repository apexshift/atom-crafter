import * as YAML from 'yaml';
import { isMap, isScalar } from 'yaml';
import { transplant } from './transplant.ts';

export interface YamlEdit {
  path: Array<string | number>;
  value: unknown;
  rename?: string;
}

const PARSE_OPTIONS = { keepSourceTokens: true } as const;

const STRINGIFY_OPTIONS = { lineWidth: 0, flowCollectionPadding: false } as const;

export const parseData = (text: string): unknown => YAML.parse(text) ?? null;

export const parseDocument = (text: string) => YAML.parseDocument(text, PARSE_OPTIONS);

const isPrimitive = (v: unknown): v is string | number | boolean | null =>
  v === null || ['string', 'number', 'boolean'].includes(typeof v);

export const DELETE = Symbol('delete');

export function applyEdits(text: string, edits: YamlEdit[]): string {
  if (!edits.length) return text;
  const doc = parseDocument(text);

  const before = doc.toString(STRINGIFY_OPTIONS);
  for (const { path, value, rename } of edits) {

    if (rename !== undefined) {
      const parentRaw =
        path.length > 1 ? doc.getIn(path.slice(0, -1), true) : doc.contents;
      const last = path[path.length - 1];
      if (isMap(parentRaw) && last !== undefined) {
        const pair = parentRaw.items.find((item) => {
          const key = item.key;
          return isScalar(key) && key.value === last;
        });
        if (pair && isScalar(pair.key)) pair.key.value = rename;
      }
      continue;
    }
    if (!path.length) {
      if (value === DELETE) continue;
      const next = parseDocument(YAML.stringify(value, STRINGIFY_OPTIONS));
      doc.contents = next.contents;
      continue;
    }
    if (value === DELETE) {
      doc.deleteIn(path);
      continue;
    }
    const node = doc.getIn(path, true);

    if (
      isScalar(node) &&
      node.value !== undefined &&
      isPrimitive(value) &&
      typeof node.value === typeof value
    ) {
      node.value = value;
      continue;
    }
    doc.setIn(path, value);
  }
  const after = doc.toString(STRINGIFY_OPTIONS);
  return before === text ? after : transplant(text, before, after);
}

export function roundTrips(text: string): boolean {
  try {
    return parseDocument(text).toString(STRINGIFY_OPTIONS) === text;
  } catch {
    return false;
  }
}

export { YAML };
