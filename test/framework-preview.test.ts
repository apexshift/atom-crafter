// @vitest-environment jsdom
// Live preview plumbing: the canvas injects one <style id="atomcrafter-framework-preview">
// and updates it in place.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import ts from 'typescript';
import { describe, expect, test } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const morphSource = fs.readFileSync(path.join(__dirname, '..', 'electron', 'morphClient.ts'), 'utf8');

function applyFrameworkPreview(css: string) {
  const start = morphSource.indexOf('function applyFrameworkPreview');
  expect(start).toBeGreaterThan(-1);
  const end = morphSource.indexOf('\nfunction fetchDoc');
  // The lifted snippet is real TypeScript, so it has to be stripped before
  // `new Function` — that only ever runs JS.
  const { outputText } = ts.transpileModule(morphSource.slice(start, end), {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  });
  const fn = new Function('document', `${outputText}\nreturn applyFrameworkPreview;`)(document) as (css: string) => void;
  fn(css);
}

describe('framework-preview — canvas style tag', () => {
  test('a preview message injects a single style tag and updates it in place', () => {
    document.head.innerHTML = '';
    applyFrameworkPreview(':root { --brand: #ff00aa; }');
    const tags = document.querySelectorAll('#atomcrafter-framework-preview');
    expect(tags).toHaveLength(1);
    expect(tags[0].tagName).toBe('STYLE');
    expect(tags[0].textContent).toContain('--brand');

    applyFrameworkPreview(':root { --brand: #00ffaa; }');
    const again = document.querySelectorAll('#atomcrafter-framework-preview');
    expect(again).toHaveLength(1);
    expect(again[0]).toBe(tags[0]);
    expect(again[0].textContent).toContain('#00ffaa');
  });

  test('the canvas hears avb:framework-preview', () => {
    expect(morphSource).toContain("msg.type === 'avb:framework-preview'");
  });
});

describe('framework-preview — replay when the canvas is ready', () => {
  test('a preview posted before the frame exists is sent again when the canvas is ready', async () => {
    const { setCanvasFrame, tellFrameworkPreview, noteCanvasReady } = await import('../src/canvasQuery.js');
    const posted: unknown[] = [];
    tellFrameworkPreview(':root { --brand: red; }');
    expect(posted).toHaveLength(0);
    setCanvasFrame({ postMessage: (m: unknown) => posted.push(m) } as any);
    noteCanvasReady();
    expect(posted).toEqual([{ type: 'avb:framework-preview', css: ':root { --brand: red; }' }]);
    setCanvasFrame(null);
  });
});
