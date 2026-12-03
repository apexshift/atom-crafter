import fs from 'node:fs';

export function probeWrite(file: string, text: string): void {
  fs.writeFileSync(file, text, 'utf8');
}
