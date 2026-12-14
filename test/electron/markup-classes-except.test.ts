// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { readMarkupClasses } from '../../electron-main/project/markupClasses.ts';

let root = '';

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function write(files: Record<string, string>): void {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'markup-except-'));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
}

describe('readMarkupClasses with except', () => {
  test('leaves out the classes of the excluded file only', () => {
    write({
      'src/pages/index.astro': '<h1 class="ace-k3f9q28b shared"></h1>',
      'src/components/Card.astro': '<div class="ace-bbbbb2i2 shared"></div>',
      'src/styles/site.css': '.ace-ccccc39a { a: 1; }',
    });
    expect(readMarkupClasses(root)).toEqual(['ace-bbbbb2i2', 'ace-k3f9q28b', 'shared']);
    expect(readMarkupClasses(root, 'src/pages/index.astro')).toEqual(['ace-bbbbb2i2', 'shared']);
    expect(readMarkupClasses(root, path.join(root, 'src/pages/index.astro'))).toEqual(['ace-bbbbb2i2', 'shared']);
  });
});
