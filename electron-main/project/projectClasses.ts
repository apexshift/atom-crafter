import fs from 'node:fs';
import path from 'node:path';

const SOURCE = /\.(astro|css|scss|less|html|jsx|tsx|js|ts|vue|svelte)$/i;
const SHEET = /\.(css|scss|less)$/i;
const CSS_CLASS = /(?:^|[\s,{>~+()])\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g;
const ATTR = /class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const STYLE = /<style[^>]*>([\s\S]*?)<\/style>/gi;

function sourceFiles(dir: string, out: string[]): string[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (SOURCE.test(entry.name)) out.push(full);
  }
  return out;
}

function addCssClasses(css: string, out: Set<string>): void {
  for (const m of css.matchAll(CSS_CLASS)) if (m[1] !== undefined) out.add(m[1]);
}

export function readProjectClasses(root: string): string[] {
  const out = new Set<string>();
  for (const file of sourceFiles(path.join(root, 'src'), [])) {
    let content: string;
    try {
      content = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    if (SHEET.test(file)) {
      addCssClasses(content, out);
      continue;
    }
    for (const m of content.matchAll(ATTR)) {
      for (const token of (m[1] ?? m[2] ?? '').split(/\s+/)) if (token) out.add(token);
    }
    for (const m of content.matchAll(STYLE)) if (m[1] !== undefined) addCssClasses(m[1], out);
  }
  return [...out].sort();
}
