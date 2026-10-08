// Shared types for ComponentPropertiesPanel — importable by both renderer
// and main process without circular dependencies.

export const MAX_PROP_NAME_LENGTH = 64;
export const MAX_PROP_TYPE_LENGTH = 256;
export const MAX_PROP_DESCRIPTION_LENGTH = 512;
/** Cap for default value expressions / literal text (independent of tooltip length). */
export const MAX_PROP_DEFAULT_LENGTH = 2048;
export const MAX_PROP_COUNT = 64;

/** editable: full settings; override: inherited HTML (name locked); restricted: read-only. */
export type PropertyEditing = 'editable' | 'override' | 'restricted';

export interface ComponentProperty {
  name: string;
  type: string;
  optional: boolean;
  readonly: boolean;
  defaultValue?: string;
  description?: string;
  editing: PropertyEditing;
  /** Why override/restricted — shown in settings; falls back to checklist defaults. */
  editingReason?: string;
}

const OVERRIDE_REASON = 'This HTML attribute will be declared locally when you save it.';
const RESTRICTED_REASON = 'Edit this prop’s declaration in source.';

/** Author-facing reason for override/restricted props (checklist fallbacks when unset). */
export function propEditingReason(prop: ComponentProperty): string | undefined {
  if (prop.editing === 'editable') return undefined;
  const custom = prop.editingReason?.trim();
  if (custom) return custom;
  return prop.editing === 'override' ? OVERRIDE_REASON : RESTRICTED_REASON;
}

/** Result of reading a component's props from source. */
export interface ComponentProperties {
  props: ComponentProperty[];
  frontmatter: string;
  /** true when the Props type is too complex to edit safely (generics, imported, multiple declarations, complex destructure). */
  advanced: boolean;
}

export interface PropertyOrigin {
  name: string;
  line: number;
  column: number;
}

export interface PropertyOptionRename {
  from: string;
  to: string;
}

export type PropertyChange =
  | {
      kind: 'save';
      name: string;
      type: string;
      optional: boolean;
      /** TypeScript `readonly` modifier on the prop — omitted means leave unchanged / false on add. */
      readonly?: boolean;
      defaultValue?: string;
      description?: string;
    }
  | { kind: 'remove'; name: string }
  | { kind: 'order'; names: string[] }
  | { kind: 'options'; name: string; options: string[] }
  | { kind: 'source'; source: string };

export class PropertyParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PropertyParseError';
  }
}

// Runtime parsers

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function requireString(v: unknown, field: string): string {
  if (typeof v !== 'string') throw new PropertyParseError(`${field} must be a string`);
  return v;
}

function requireBoolean(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw new PropertyParseError(`${field} must be a boolean`);
  return v;
}

function requireStringArray(v: unknown, field: string): string[] {
  if (!Array.isArray(v) || !v.every((item) => typeof item === 'string')) {
    throw new PropertyParseError(`${field} must be a string array`);
  }
  // eslint-disable-next-line local/no-unvalidated-assertion
  return v as string[];
}

function parseSaveChange(raw: Record<string, unknown>): Extract<PropertyChange, { kind: 'save' }> {
  const name = requireString(raw['name'], 'name');
  const type = requireString(raw['type'], 'type');
  const optional = requireBoolean(raw['optional'], 'optional');
  const result: Extract<PropertyChange, { kind: 'save' }> = { kind: 'save', name, type, optional };
  if (raw['readonly'] !== undefined) result.readonly = requireBoolean(raw['readonly'], 'readonly');
  if (raw['defaultValue'] !== undefined) result.defaultValue = requireString(raw['defaultValue'], 'defaultValue');
  if (raw['description'] !== undefined) result.description = requireString(raw['description'], 'description');
  return result;
}

function parseRemoveChange(raw: Record<string, unknown>): Extract<PropertyChange, { kind: 'remove' }> {
  return { kind: 'remove', name: requireString(raw['name'], 'name') };
}

function parseOrderChange(raw: Record<string, unknown>): Extract<PropertyChange, { kind: 'order' }> {
  return { kind: 'order', names: requireStringArray(raw['names'], 'names') };
}

function parseOptionsChange(raw: Record<string, unknown>): Extract<PropertyChange, { kind: 'options' }> {
  return {
    kind: 'options',
    name: requireString(raw['name'], 'name'),
    options: requireStringArray(raw['options'], 'options'),
  };
}

function parseSourceChange(raw: Record<string, unknown>): Extract<PropertyChange, { kind: 'source' }> {
  return { kind: 'source', source: requireString(raw['source'], 'source') };
}

export function parsePropertyChange(raw: unknown): PropertyChange {
  if (!isObject(raw)) throw new PropertyParseError('PropertyChange must be an object');
  const kind = raw['kind'];
  if (typeof kind !== 'string') throw new PropertyParseError('PropertyChange.kind must be a string');
  switch (kind) {
    case 'save':    return parseSaveChange(raw);
    case 'remove':  return parseRemoveChange(raw);
    case 'order':   return parseOrderChange(raw);
    case 'options': return parseOptionsChange(raw);
    case 'source':  return parseSourceChange(raw);
    default: throw new PropertyParseError(`Unknown PropertyChange kind: ${kind}`);
  }
}
