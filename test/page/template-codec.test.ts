// @vitest-environment node
// Template codec bridge for the code dock HTML pane (#103).

import { createRequire } from 'module';
import { vi, afterEach } from 'vitest';
import { getTemplateCodec, resetTemplateCodecCache } from '../../src/component-model/templateCodec';
import type { Node } from '../../src/page/pageModel';
import { nameOf } from '../../src/page/node';

const require = createRequire(import.meta.url);
type AstroParserModule = {
  serializeNodes: (nodes: Node[]) => string;
  parseTemplate: (source: string) => { nodes: Node[]; clean: boolean };
};
function requireAstroParser(): AstroParserModule {
  const _m = require('../../electron/parse/astroParser.ts');
  if (typeof _m !== 'object') throw new Error('expected object');
  if (_m === null) throw new Error('expected non-null');
  return _m as AstroParserModule;
}
const { serializeNodes, parseTemplate } = requireAstroParser();

describe('getTemplateCodec', () => {
  beforeEach(() => {
    resetTemplateCodecCache();
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  test('returns null when window is missing', () => {
    vi.stubGlobal('window', undefined);
    expect(getTemplateCodec()).toBeNull();
  });

  test('returns a codec that serializes and parses markup fragments', () => {
    vi.stubGlobal('window', { bridge: { serializeNodes, parseTemplate } });
    const codec = getTemplateCodec();
    expect(codec).not.toBeNull();
    if (!codec) return;

    const markup = '<section class="hero"><h1>Hi</h1></section>\n';
    const parsed = codec.parseTemplate(markup);
    expect(parsed.clean).toBe(true);
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0].kind).toBe('element');
    expect(nameOf(parsed.nodes[0])).toBe('section');

    const out = codec.serializeNodes(parsed.nodes);
    expect(out).toContain('<section');
    expect(out).toContain('class="hero"');
    expect(out).toContain('<h1>');
    expect(out).toContain('Hi');
  });

  test('memoizes the codec object across calls', () => {
    vi.stubGlobal('window', { bridge: { serializeNodes, parseTemplate } });
    expect(getTemplateCodec()).toBe(getTemplateCodec());
  });
});
