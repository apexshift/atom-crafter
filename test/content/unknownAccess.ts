// Shared narrowing boundary for content-entries/content-refs/content-fields
// tests: entry.data (and similar dynamic JSON read off disk) is `unknown` —
// these are the two accessors every dynamic read in that trio goes through.

export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object') return {};
  if (value === null) return {};
  return value as Record<string, unknown>;
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
