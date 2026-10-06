export function isEditableInDock(format?: string): boolean {
  return format !== 'md' && format !== 'mdx';
}

export function parseLocalImports(source: string): { path: string; from: number; to: number }[] {
  const re = /(?:from|import)\s+(['"])((?:\.\.?\/|\/)[^'"]*)\1/g;
  const results: { path: string; from: number; to: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const quote = m[1] ?? "'";
    const path = m[2] ?? '';
    const from = m.index + m[0].length - 2 * quote.length - path.length;
    const to = m.index + m[0].length;
    results.push({ path, from, to });
  }
  return results;
}
