export type Fields = Readonly<Record<string, unknown>>;
export type Read<T> = (raw: unknown, what: string) => T;

export function isFields(raw: unknown): raw is Fields {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw);
}

export function fields(raw: unknown, what = 'payload'): Fields {
  if (!isFields(raw)) throw new Error(`${what} must be an object`);
  return raw;
}

export function text(raw: unknown, what: string): string {
  if (typeof raw !== 'string') throw new Error(`${what} must be a string`);
  return raw;
}

export function bool(raw: unknown, what: string): boolean {
  if (typeof raw !== 'boolean') throw new Error(`${what} must be a boolean`);
  return raw;
}

export function finite(raw: unknown, what: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) throw new Error(`${what} must be a finite number`);
  return raw;
}

export function list<T>(read: Read<T>): Read<T[]> {
  return (raw, what) => {
    if (!Array.isArray(raw)) throw new Error(`${what} must be an array`);
    return raw.map((item: unknown, i) => read(item, `${what}[${i}]`));
  };
}

export function nullable<T>(read: Read<T>): Read<T | null> {
  return (raw, what) => (raw === null ? null : read(raw, what));
}

export function optional<K extends string, T>(f: Fields, key: K, read: Read<T>): { [P in K]?: T } {
  const out: { [P in K]?: T } = {};
  const value = f[key];
  if (value !== undefined) out[key] = read(value, key);
  return out;
}

export function projectPath(f: Fields): { projectPath?: string } {
  return optional(f, 'projectPath', text);
}

export function parseOptionalProjectPath(raw: unknown): string | undefined {
  return raw == null ? undefined : text(raw, 'projectPath');
}
