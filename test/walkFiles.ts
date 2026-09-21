import fs from 'node:fs';
import path from 'node:path';

/** Recursively collect absolute paths under `dir` whose filename satisfies `match`. */
export function walkFiles(dir: string, match: (name: string) => boolean): string[] {
  const found: string[] = [];
  const walk = (current: string) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (match(entry.name)) found.push(full);
    }
  };
  walk(dir);
  return found.sort();
}
