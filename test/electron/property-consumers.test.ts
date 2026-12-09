// @vitest-environment node
// Pure-filesystem tests for readPropertyConsumers (#274) — finding every
// consumer of a component (and the files it can't safely rewrite for).

import fs from 'fs';
import os from 'os';
import path from 'path';
import { readPropertyConsumers } from '../../electron-main/properties/propertyConsumers.ts';

function project() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-consumers-'));
  const put = (rel: string, text: string) => {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text, 'utf8');
    return abs;
  };
  return { dir, put };
}

describe('readPropertyConsumers', () => {
  test('finds .astro files that import the component', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put('src/pages/index.astro', '---\nimport Card from "../components/Card.astro";\n---\n<Card title="Hi" />\n');
    put('src/pages/other.astro', '---\nimport Foo from "../components/Foo.astro";\n---\n<Foo />\n');

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(1);
    expect(result.value[0].rel).toBe('src/pages/index.astro');
    expect(result.value[0].names).toEqual(['Card']);
  });

  test('finds .mdx files that import the component', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put('src/pages/post.mdx', '---\ntitle: Post\n---\nimport Card from "../components/Card.astro";\n\n<Card title="Hi" />\n');

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((c) => c.rel)).toEqual(['src/pages/post.mdx']);
  });

  test('resolves tsconfig path aliases', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put('tsconfig.json', '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }');
    put('src/pages/aliased.astro', '---\nimport Card from "@/components/Card.astro";\n---\n<Card title="Hi" />\n');

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.map((c) => c.rel)).toEqual(['src/pages/aliased.astro']);
  });

  test('ignores files that do not import the component', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put('src/pages/index.astro', '<Card title="unrelated markup, no import" />\n');

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(0);
  });

  test('collects multiple local names when a file imports it more than once', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put(
      'src/pages/index.astro',
      '---\nimport Card from "../components/Card.astro";\nimport Card2 from "../components/Card.astro";\n---\n<Card title="a" /><Card2 title="b" />\n'
    );

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value[0].names.sort()).toEqual(['Card', 'Card2']);
  });

  test('errors when a consumer re-exports the component', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put('src/components/index.astro', '---\nexport { default as Card } from "./Card.astro";\n---\n');

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('reexport');
  });

  test('errors when a consumer imports the component dynamically', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put(
      'src/pages/index.astro',
      '---\nconst Card = (await import("../components/Card.astro")).default;\n---\n<Card title="Hi" />\n'
    );

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('dynamic-import');
  });

  test('errors when a consumer uses the component from frontmatter JS', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put(
      'src/pages/index.astro',
      '---\nimport Card from "../components/Card.astro";\nconst renderers = [Card];\n---\n<Card title="Hi" />\n'
    );

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('frontmatter-usage');
  });

  test('errors when a consumer is a file type the rename cannot rewrite', () => {
    const { dir, put } = project();
    const card = put('src/components/Card.astro', '---\ninterface Props { title: string }\n---\n<div>{title}</div>\n');
    put(
      'src/components/CardWrapper.tsx',
      'import Card from "../components/Card.astro";\nexport default function CardWrapper() { return <Card title="Hi" />; }\n'
    );

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('unsupported');
  });

  test('excludes the definition file itself', () => {
    const { dir, put } = project();
    const card = put(
      'src/components/Card.astro',
      '---\ninterface Props { title: string }\nconst { title } = Astro.props;\n---\n<div>{title}</div>\n'
    );

    const result = readPropertyConsumers({ projectPath: dir, file: card });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toHaveLength(0);
  });
});
