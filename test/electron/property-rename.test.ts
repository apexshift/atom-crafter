// @vitest-environment node
// Pure-function tests for propertyRename.ts (#274) — rewriting one file's
// source for a project-wide prop rename. No filesystem, no IPC.

import {
  renameComponentReferences,
  renameComponentOptionValues,
  diffOptionRenames,
} from '../../electron-main/properties/propertyRename.ts';

describe('renameComponentReferences — consumer call sites', () => {
  test('renames a quoted attribute', () => {
    const src = '---\nimport Card from "./Card.astro";\n---\n<Card title="Hi" />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('<Card heading="Hi" />');
  });

  test('renames an expression attribute', () => {
    const src = '---\nimport Card from "./Card.astro";\n---\n<Card title={value} />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('<Card heading={value} />');
  });

  test('renames every instance across the file', () => {
    const src = '---\nimport Card from "./Card.astro";\n---\n<Card title="a" />\n<div><Card title="b" /></div>\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain('<Card heading="a" />');
      expect(result.value).toContain('<Card heading="b" />');
    }
  });

  test('renames a call site nested inside an expression (e.g. .map)', () => {
    const src = '---\n---\n{items.map((i) => <Card key={i} title="a" />)}\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('heading="a"');
  });

  test('rewrites a shorthand attribute to keep passing the same value', () => {
    const src = '---\n---\n<Card {title} />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('<Card heading={title} />');
  });

  test('ignores attributes on elements with a different name', () => {
    const src = '---\n---\n<OtherThing title="a" />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(src);
  });

  test('renames sites for any of several local names', () => {
    const src = '---\n---\n<Card title="a" /><Card2 title="b" />\n';
    const result = renameComponentReferences(src, ['Card', 'Card2'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain('<Card heading="a" />');
      expect(result.value).toContain('<Card2 heading="b" />');
    }
  });

  test('errors with code "spread" when a matched element spreads its attributes', () => {
    const src = '---\n---\n<Card {...rest} />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('spread');
  });

  test('does not write anything when a spread error is returned', () => {
    const src = '---\n---\n<Card title="a" /><Card {...rest} />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(false);
  });

  test('errors with code "collision" when the new name is already used at a call site', () => {
    const src = '---\n---\n<Card title="a" heading="already there" />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('collision');
  });

  test('no matching attribute leaves the source untouched', () => {
    const src = '---\n---\n<Card size="sm" />\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(src);
  });
});

describe('renameComponentReferences — owner (definition) file', () => {
  test('renames the interface member', () => {
    const src = '---\ninterface Props {\n  title: string;\n}\nconst { title } = Astro.props;\n---\n<div>{title}</div>\n';
    const result = renameComponentReferences(src, [], { from: 'title', to: 'heading' }, true);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('interface Props {\n  heading: string;\n}');
  });

  test('renames the destructure key but keeps the local variable name', () => {
    const src = '---\ninterface Props {\n  title: string;\n}\nconst { title } = Astro.props;\n---\n<div>{title}</div>\n';
    const result = renameComponentReferences(src, [], { from: 'title', to: 'heading' }, true);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain('const { heading: title } = Astro.props;');
      // The template's own reference to the local variable is unaffected —
      // it was never renamed, so it still resolves.
      expect(result.value).toContain('<div>{title}</div>');
    }
  });

  test('renames an explicit destructure alias\'s key, keeping its local name', () => {
    const src = '---\ninterface Props {\n  title: string;\n}\nconst { title: heading } = Astro.props;\n---\n<div>{heading}</div>\n';
    const result = renameComponentReferences(src, [], { from: 'title', to: 'newTitle' }, true);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('const { newTitle: heading } = Astro.props;');
  });

  test('renames Astro.props.propName property accesses in the frontmatter', () => {
    const src =
      '---\ninterface Props {\n  title: string;\n}\nconst label = Astro.props.title;\n---\n<div>{label}</div>\n';
    const result = renameComponentReferences(src, [], { from: 'title', to: 'heading' }, true);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('Astro.props.heading');
  });

  test('renames Props["propName"] indexed type references', () => {
    const src =
      '---\ninterface Props {\n  title: string;\n}\ntype TitleType = Props["title"];\n---\n<div></div>\n';
    const result = renameComponentReferences(src, [], { from: 'title', to: 'heading' }, true);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('Props["heading"]');
  });

  test('non-owner files never touch Astro.props or Props[...] text', () => {
    const src = '---\n---\n<Card title="a" />\n<!-- Props["title"] and Astro.props.title in a comment -->\n';
    const result = renameComponentReferences(src, ['Card'], { from: 'title', to: 'heading' }, false);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain('Props["title"]');
      expect(result.value).toContain('Astro.props.title');
    }
  });
});

describe('renameComponentOptionValues', () => {
  test('rewrites a quoted string literal value', () => {
    const src = '---\n---\n<Button size="sm" />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('<Button size="small" />');
  });

  test('rewrites a quoted value even with whitespace around the `=`', () => {
    const src = '---\n---\n<Button size = "sm" />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain('<Button size = "small" />');
  });

  test('rewrites an expression value even with whitespace around braces', () => {
    const src = "---\n---\n<Button size={ 'sm' } />\n";
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain("size={ 'small' }");
  });

  test('rewrites a string literal inside an expression attribute', () => {
    const src = "---\n---\n<Button size={'sm'} />\n";
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toContain("size={'small'}");
  });

  test('leaves a different value alone', () => {
    const src = '---\n---\n<Button size="lg" />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(src);
  });

  test('leaves a non-literal expression alone (a variable, not the renamed value)', () => {
    const src = '---\n---\n<Button size={sizeVar} />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(src);
  });

  test('leaves a different attribute alone', () => {
    const src = '---\n---\n<Button variant="sm" />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toBe(src);
  });

  test('errors with code "spread" on a dynamic prop spread', () => {
    const src = '---\n---\n<Button {...rest} />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [{ from: 'sm', to: 'small' }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('spread');
  });

  test('applies a rotation without chaining renames into each other', () => {
    // 'a'|'b'|'c' -> 'b'|'c'|'a' diffs to three renames: a->b, b->c, c->a.
    // Applied one at a time against the same source, a->b's own output
    // would then match b->c, and so on — every site ending up 'a' instead
    // of rotating. A single pass must not let that happen.
    const src = '---\n---\n<Button size="a" /><Button size="b" /><Button size="c" />\n';
    const result = renameComponentOptionValues(src, ['Button'], 'size', [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toContain('<Button size="b" />');
      expect(result.value).toContain('<Button size="c" />');
      expect(result.value).toContain('<Button size="a" />');
    }
  });
});

describe('diffOptionRenames', () => {
  test('finds a same-position value change in a literal union', () => {
    const renames = diffOptionRenames(`'sm' | 'md' | 'lg'`, ['small', 'md', 'lg']);
    expect(renames).toEqual([{ from: 'sm', to: 'small' }]);
  });

  test('yields nothing for a pure add', () => {
    const renames = diffOptionRenames(`'sm' | 'md'`, ['sm', 'md', 'lg']);
    expect(renames).toEqual([]);
  });

  test('yields nothing when the old type is not a simple literal union', () => {
    const renames = diffOptionRenames('string', ['small']);
    expect(renames).toEqual([]);
  });

  test('yields nothing when nothing changed', () => {
    const renames = diffOptionRenames(`'sm' | 'md'`, ['sm', 'md']);
    expect(renames).toEqual([]);
  });
});
