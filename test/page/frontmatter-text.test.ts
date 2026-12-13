import { parsePage } from '../../engine/astro/parsePage.ts';
import { frontmatterImportCount, frontmatterText } from '../../engine/astro/print.ts';
import { findImportOf } from '../../engine/page/dataSuggest.ts';

const modelOf = (frontmatter: string) => {
  const parsed = parsePage(`---\n${frontmatter}\n---\n<html lang="en"><body></body></html>\n`);
  if (!parsed.editable || !parsed.model) throw new Error('page did not parse');
  return parsed.model;
};

describe('page frontmatter text', () => {
  test('keeps an import written above a component import', () => {
    const frontmatter = [
      "import '../styles/verify.css';",
      "import * as site from '../lib/site.ts';",
      "import Card from '../components/Card.astro';",
      '',
      'const year = 2026;',
    ].join('\n');
    const text = frontmatterText(modelOf(frontmatter));
    expect(text).toBe(frontmatter);
    expect(findImportOf(text, 'site')).toEqual({ name: 'site', spec: '../lib/site.ts' });
  });

  test('counts each import statement once', () => {
    expect(frontmatterImportCount(modelOf(''))).toBe(0);
    expect(frontmatterImportCount(modelOf("import '../styles/verify.css';"))).toBe(1);
    expect(frontmatterImportCount(modelOf([
      "import '../styles/verify.css';",
      "import Card from '../components/Card.astro';",
      "import { a, b } from '../lib/data.ts';",
      'const later = await import("../lib/lazy.ts");',
    ].join('\n')))).toBe(3);
  });
});
