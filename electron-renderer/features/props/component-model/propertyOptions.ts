// consumer: prop schema literal-union Options helpers for PropertyEditor (#394)
import { MAX_PROP_COUNT, type PropertyOptionRename } from '../../../../shared/componentProperties.ts';

export type { PropertyOptionRename };

/** Seed type for the curated “Options (union)” catalogue choice. */
export const UNION_TYPE_SEED = '"Option 1" | "Option 2"';

const LITERAL_TOKEN = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|true|false/g;

/**
 * Tokenise a type string into literal-union members when the whole type is a
 * union of string/number/boolean literals. Returns the source tokens (quotes
 * preserved) so `"true"` and `true` stay distinct. Undefined for anything else.
 */
export function literalOptions(type: string): readonly string[] | undefined {
  const tokens = type.match(LITERAL_TOKEN);
  if (!tokens || tokens.length < 1 || tokens.length > MAX_PROP_COUNT) {
    return undefined;
  }
  const remaining = type.replace(LITERAL_TOKEN, '');
  if (!/^\s*(?:\|\s*)*$/.test(remaining)) {
    return undefined;
  }
  if ((remaining.match(/\|/g)?.length ?? 0) !== tokens.length - 1) {
    return undefined;
  }
  return tokens;
}

/** Visible label for a literal-union token (`"ghost"` → `ghost`, `true` → `true`). */
export function optionLabel(option: string): string {
  if (option.length >= 2 && option.startsWith('"') && option.endsWith('"')) {
    try {
      // eslint-disable-next-line local/no-unvalidated-assertion
      return JSON.parse(option) as string;
    } catch {
      return option.slice(1, -1);
    }
  }
  if (option.length >= 2 && option.startsWith("'") && option.endsWith("'")) {
    return option.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
  return option;
}

/**
 * Bare option values for `{ kind: 'options' }` IPC — strips quotes from string
 * literals, leaves number/boolean tokens as their source text.
 */
export function bareOptionValues(type: string): string[] | undefined {
  const tokens = literalOptions(type);
  if (!tokens) return undefined;
  // IPC `optionsTypeString` only round-trips strings and numbers cleanly;
  // boolean tokens would be re-quoted as strings, so refuse those here.
  if (tokens.some((t) => t === 'true' || t === 'false')) return undefined;
  return tokens.map(optionLabel);
}
