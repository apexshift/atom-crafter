// Class names Add class offers. Markup and scripts under src/ and public/.
// A stylesheet class stays out of this list. project:classes keeps that name.

import fs from 'node:fs';
import path from 'node:path';
import { collectMarkupClasses, MARKUP_EXTENSIONS, SCRIPT_EXTENSIONS } from '../../engine/class/classSource.ts';

function walk(dir: string, onFile: (file: string) => void): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, onFile);
    else if (entry.isFile()) onFile(full);
  }
}

export function readMarkupClasses(root: string, except?: string): string[] {
  const out = new Set<string>();
  const skip = except === undefined ? null : path.resolve(root, except);
  for (const dir of ['src', 'public']) {
    walk(path.join(root, dir), (file) => {
      if (file === skip) return;
      const ext = path.extname(file).toLowerCase();
      if (!MARKUP_EXTENSIONS.has(ext) && !SCRIPT_EXTENSIONS.has(ext)) return;
      let text: string;
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch {
        return;
      }
      collectMarkupClasses(text, ext, out);
    });
  }
  return [...out].sort();
}
