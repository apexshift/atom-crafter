export type NodeId = (start: number, end: number, role?: string) => string;

export function nodeIds(prefix: string): NodeId {
  const seen = new Map<string, number>();
  return (start, end, role) => {
    const body = role ? `${start}-${end}-${role}` : `${start}-${end}`;
    const key = `${prefix}${body}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return n === 0 ? key : `${key}.${n}`;
  };
}
