// @vitest-environment node
// Template codec bridge for the code dock HTML pane (#103).

import { createRequire } from 'module';
import { getTemplateCodec, resetTemplateCodecCache } from '../src/templateCodec';
import type { Node } from '../src/page/pageModel';

const require = createRequire(import.meta.url);
const { serializeNodes, parseTemplate } = require('../electron/astroParser.ts') as {
  serializeNodes: (nodes: Node[]) => string;
  parseTemplate: (source: string) => { nodes: Node[]; clean: boolean };
};

describe('getTemplateCodec', () => {
  beforeEach(() => {
    resetTemplateCodecCache();
  });

  test('returns null when window is missing', () => {
    const prev = (globalThis as any).window;
    delete (globalThis as any).window;
    expect(getTemplateCodec()).toBeNull();
    (globalThis as any).window = prev;
  });

  test('returns a codec that serializes and parses markup fragments', () => {
    (globalThis as any).window = {
      avb: { serializeNodes, parseTemplate },
    };
    const codec = getTemplateCodec();
    expect(codec).not.toBeNull();
    if (!codec) return;

    const markup = '<section class="hero"><h1>Hi</h1></section>\n';
    const parsed = codec.parseTemplate(markup);
    expect(parsed.clean).toBe(true);
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0].kind).toBe('element');
    expect(parsed.nodes[0].name).toBe('section');

    const out = codec.serializeNodes(parsed.nodes);
    expect(out).toContain('<section');
    expect(out).toContain('class="hero"');
    expect(out).toContain('<h1>');
    expect(out).toContain('Hi');
  });

  test('memoizes the codec object across calls', () => {
    (globalThis as any).window = {
      avb: { serializeNodes, parseTemplate },
    };
    expect(getTemplateCodec()).toBe(getTemplateCodec());
  });
});
