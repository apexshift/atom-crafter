// @vitest-environment node
// Pure-function tests for readComponentProperties and editPropertyDefinition —
// no IPC, no filesystem.

import { readComponentProperties } from '../../electron-main/properties/readComponentProperties.ts';
import { editPropertyDefinition } from '../../electron-main/properties/propertyDefinitions.ts';
import { parsePropertyChange, PropertyParseError } from '../../shared/componentProperties.ts';

const astro = (frontmatter: string, body = '') =>
  `---\n${frontmatter}\n---\n${body}`;

describe('readComponentProperties — interface Props', () => {
  test('reads a simple interface', () => {
    const src = astro(`interface Props {
  title: string;
  count?: number;
}`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(false);
    expect(result.props).toHaveLength(2);
    const title = result.props.find((p) => p.name === 'title')!;
    expect(title.type).toBe('string');
    expect(title.optional).toBe(false);
    expect(title.readonly).toBe(false);
    expect(title.editing).toBe('editable');
    const count = result.props.find((p) => p.name === 'count')!;
    expect(count.optional).toBe(true);
  });

  test('reads readonly modifier', () => {
    const src = astro(`interface Props {
  readonly id: string;
  label: string;
}`);
    const result = readComponentProperties(src);
    expect(result.props.find((p) => p.name === 'id')!.readonly).toBe(true);
    expect(result.props.find((p) => p.name === 'label')!.readonly).toBe(false);
  });

  test('reads default values from Astro.props destructure', () => {
    const src = astro(`interface Props {
  title: string;
  count: number;
}
const { title = 'Hello world', count = 42 } = Astro.props;`);
    const result = readComponentProperties(src);
    expect(result.props.find((p) => p.name === 'title')!.defaultValue).toBe("'Hello world'");
    expect(result.props.find((p) => p.name === 'count')!.defaultValue).toBe('42');
  });

  test('reads JSDoc descriptions', () => {
    const src = astro(`interface Props {
  /** The page title */
  title: string;
  /** Number of items to display */
  count?: number;
}`);
    const result = readComponentProperties(src);
    expect(result.props.find((p) => p.name === 'title')!.description).toBe('The page title');
    expect(result.props.find((p) => p.name === 'count')!.description).toBe('Number of items to display');
  });

  test('includes frontmatter text', () => {
    const fm = `interface Props { title: string; }`;
    const src = astro(fm);
    expect(readComponentProperties(src).frontmatter).toBe(fm);
  });
});

describe('readComponentProperties — type Props', () => {
  test('reads a type alias with object literal', () => {
    const src = astro(`type Props = {
  label: string;
  active?: boolean;
};`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(false);
    expect(result.props).toHaveLength(2);
    expect(result.props.find((p) => p.name === 'label')!.type).toBe('string');
    expect(result.props.find((p) => p.name === 'active')!.optional).toBe(true);
  });
});

describe('readComponentProperties — advanced detection', () => {
  test('generic Props interface is advanced but props are still surfaced', () => {
    const src = astro(`interface Props<T> {
  value: T;
}`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
    expect(result.props).toHaveLength(1);
    expect(result.props[0].name).toBe('value');
    expect(result.props[0].editing).toBe('restricted');
  });

  test('multiple Props declarations is advanced and props are merged', () => {
    const src = astro(`interface Props {
  title: string;
}
interface Props {
  extra: boolean;
}`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
    expect(result.props).toHaveLength(2);
    expect(result.props.every((p) => p.editing === 'restricted')).toBe(true);
  });

  test('type alias referencing another type is advanced', () => {
    const src = astro(`type SeoProps = { title: string };
type Props = SeoProps;`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
  });

  test('Astro.props used but no Props declaration is advanced (imported type)', () => {
    const src = astro(`const { title } = Astro.props;`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
    expect(result.props).toHaveLength(0);
  });

  test('rest element in destructure is advanced but props are still surfaced', () => {
    const src = astro(`interface Props {
  title: string;
}
const { title, ...rest } = Astro.props;`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
    expect(result.props).toHaveLength(1);
    expect(result.props[0].editing).toBe('restricted');
  });

  test('advanced props have restricted editing', () => {
    const src = astro(`interface Props<T> { value: T; }`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(true);
    expect(result.props[0].editing).toBe('restricted');
  });

  test('non-advanced props have editable editing', () => {
    const src = astro(`interface Props { title: string; }`);
    const result = readComponentProperties(src);
    expect(result.props[0].editing).toBe('editable');
  });
});

describe('readComponentProperties — no props', () => {
  test('component with no frontmatter returns empty non-advanced', () => {
    const result = readComponentProperties('<div>Hello</div>');
    expect(result.advanced).toBe(false);
    expect(result.props).toHaveLength(0);
  });

  test('frontmatter with no Props type returns empty non-advanced', () => {
    const src = astro(`const greeting = 'Hello';`);
    const result = readComponentProperties(src);
    expect(result.advanced).toBe(false);
    expect(result.props).toHaveLength(0);
  });
});

describe('parsePropertyChange — valid payloads', () => {
  test('save change', () => {
    const change = parsePropertyChange({
      kind: 'save',
      name: 'title',
      type: 'string',
      optional: false,
    });
    expect(change.kind).toBe('save');
    if (change.kind === 'save') {
      expect(change.name).toBe('title');
      expect(change.type).toBe('string');
      expect(change.optional).toBe(false);
    }
  });

  test('save change with optional fields', () => {
    const change = parsePropertyChange({
      kind: 'save',
      name: 'title',
      type: 'string',
      optional: true,
      readonly: true,
      defaultValue: "'Hello'",
      description: 'The title',
    });
    if (change.kind === 'save') {
      expect(change.readonly).toBe(true);
      expect(change.defaultValue).toBe("'Hello'");
      expect(change.description).toBe('The title');
    }
  });

  test('remove change', () => {
    const change = parsePropertyChange({ kind: 'remove', name: 'title' });
    expect(change).toEqual({ kind: 'remove', name: 'title' });
  });

  test('order change', () => {
    const change = parsePropertyChange({ kind: 'order', names: ['b', 'a'] });
    expect(change).toEqual({ kind: 'order', names: ['b', 'a'] });
  });

  test('options change', () => {
    const change = parsePropertyChange({ kind: 'options', name: 'variant', options: ['primary', 'ghost'] });
    expect(change).toEqual({ kind: 'options', name: 'variant', options: ['primary', 'ghost'] });
  });

  test('source change', () => {
    const change = parsePropertyChange({ kind: 'source', source: 'const x = 1;' });
    expect(change).toEqual({ kind: 'source', source: 'const x = 1;' });
  });
});

describe('parsePropertyChange — invalid payloads', () => {
  test('rejects non-object', () => {
    expect(() => parsePropertyChange('not an object')).toThrow(PropertyParseError);
  });

  test('rejects missing kind', () => {
    expect(() => parsePropertyChange({ name: 'title' })).toThrow(PropertyParseError);
  });

  test('rejects unknown kind', () => {
    expect(() => parsePropertyChange({ kind: 'unknown', name: 'x' })).toThrow(PropertyParseError);
  });

  test('rejects save with wrong type for optional', () => {
    expect(() =>
      parsePropertyChange({ kind: 'save', name: 'x', type: 'string', optional: 'yes' })
    ).toThrow(PropertyParseError);
  });

  test('rejects remove without name', () => {
    expect(() => parsePropertyChange({ kind: 'remove', name: 42 })).toThrow(PropertyParseError);
  });

  test('rejects order with non-string-array names', () => {
    expect(() => parsePropertyChange({ kind: 'order', names: [1, 2] })).toThrow(PropertyParseError);
  });
});

describe('editPropertyDefinition — save add', () => {
  test('inserts a new member into interface Props and the Astro.props binding', () => {
    const src = astro(`interface Props {
  title: string;
}
const { title } = Astro.props;`);
    const result = editPropertyDefinition(src, {
      kind: 'save',
      name: 'count',
      type: 'number',
      optional: true,
      defaultValue: '0',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = readComponentProperties(result.value);
    expect(read.props.map((p) => p.name)).toEqual(['title', 'count']);
    const count = read.props.find((p) => p.name === 'count')!;
    expect(count.type).toBe('number');
    expect(count.optional).toBe(true);
    expect(count.defaultValue).toBe('0');
    expect(result.value).toContain('count = 0');
  });

  // Guard for #625: added properties must not carry blank lines between them.
  test('no blank lines between consecutive properties (#625)', () => {
    // Build up four props one at a time, matching the scenario in the issue.
    let src = astro(`interface Props {
  title?: string;
}
const { title } = Astro.props;`);
    for (const name of ['subtitle', 'ctaLabel', 'ctaHref']) {
      const r = editPropertyDefinition(src, { kind: 'save', name, type: 'string', optional: true });
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      src = r.value;
    }
    // All four props must appear on adjacent lines — no blank line between any pair.
    expect(src).toContain(
      '  title?: string;\n  subtitle?: string;\n  ctaLabel?: string;\n  ctaHref?: string;'
    );
  });
});

describe('editPropertyDefinition — save edit', () => {
  test('updates type, optional marker, default, and description in place', () => {
    const src = astro(`interface Props {
  /** Old docs */
  title: string;
}
const { title = 'Hi' } = Astro.props;`);
    const result = editPropertyDefinition(src, {
      kind: 'save',
      name: 'title',
      type: 'string',
      optional: true,
      defaultValue: "'Hello'",
      description: 'New docs',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = readComponentProperties(result.value);
    const title = read.props.find((p) => p.name === 'title')!;
    expect(title.optional).toBe(true);
    expect(title.defaultValue).toBe("'Hello'");
    expect(title.description).toBe('New docs');
  });

  test('writes and clears the readonly modifier on save', () => {
    const src = astro(`interface Props {
  id: string;
}
const { id } = Astro.props;`);
    const madeReadonly = editPropertyDefinition(src, {
      kind: 'save',
      name: 'id',
      type: 'string',
      optional: false,
      readonly: true,
    });
    expect(madeReadonly.ok).toBe(true);
    if (!madeReadonly.ok) return;
    expect(madeReadonly.value).toMatch(/readonly\s+id:\s*string/);
    expect(readComponentProperties(madeReadonly.value).props.find((p) => p.name === 'id')!.readonly).toBe(
      true
    );

    const cleared = editPropertyDefinition(madeReadonly.value, {
      kind: 'save',
      name: 'id',
      type: 'string',
      optional: false,
      readonly: false,
    });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.value).not.toMatch(/readonly\s+id/);
    expect(readComponentProperties(cleared.value).props.find((p) => p.name === 'id')!.readonly).toBe(false);
  });

  test('retains the authored type alias when the type string is unchanged', () => {
    const src = astro(`type Title = string;
interface Props {
  title: Title;
}
const { title } = Astro.props;`);
    const result = editPropertyDefinition(src, {
      kind: 'save',
      name: 'title',
      type: 'Title',
      optional: false,
      description: 'A title',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toMatch(/title:\s*Title/);
    expect(result.value).not.toMatch(/title:\s*string/);
  });
});

describe('editPropertyDefinition — remove', () => {
  test('deletes the interface member and binding when unused', () => {
    const src = astro(`interface Props {
  title: string;
  count: number;
}
const { title, count } = Astro.props;`, '<p>ok</p>');
    const result = editPropertyDefinition(src, { kind: 'remove', name: 'count' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = readComponentProperties(result.value);
    expect(read.props.map((p) => p.name)).toEqual(['title']);
    expect(result.value).not.toMatch(/\bcount\b/);
  });

  test('refuses with in-use when the prop is still referenced in the template', () => {
    const src = astro(`interface Props {
  title: string;
}
const { title } = Astro.props;`, '<h1>{title}</h1>');
    const result = editPropertyDefinition(src, { kind: 'remove', name: 'title' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('in-use');
  });
});

describe('editPropertyDefinition — order', () => {
  test('reorders interface members to match the supplied names', () => {
    const src = astro(`interface Props {
  title: string;
  count: number;
}
const { title, count } = Astro.props;`);
    const result = editPropertyDefinition(src, { kind: 'order', names: ['count', 'title'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = readComponentProperties(result.value);
    expect(read.props.map((p) => p.name)).toEqual(['count', 'title']);
  });

  test('returns an error when names do not exactly match the current set', () => {
    const src = astro(`interface Props {
  title: string;
  count: number;
}`);
    const result = editPropertyDefinition(src, { kind: 'order', names: ['title'] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('order');
  });
});

describe('editPropertyDefinition — options', () => {
  test('replaces the type string for a named prop from the options list', () => {
    const src = astro(`interface Props {
  variant: 'primary' | 'ghost';
}
const { variant } = Astro.props;`);
    const result = editPropertyDefinition(src, {
      kind: 'options',
      name: 'variant',
      options: ['ghost', 'primary', 'outline'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = readComponentProperties(result.value);
    expect(read.props.find((p) => p.name === 'variant')!.type).toBe(
      '"ghost" | "primary" | "outline"'
    );
  });
});

describe('editPropertyDefinition — source', () => {
  test('replaces frontmatter when the new text parses', () => {
    const src = astro(`interface Props {
  title: string;
}`);
    const result = editPropertyDefinition(src, {
      kind: 'source',
      source: `interface Props {\n  label: string;\n}\n`,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(readComponentProperties(result.value).props.map((p) => p.name)).toEqual(['label']);
  });

  test('returns syntax when the new frontmatter does not parse', () => {
    const src = astro(`interface Props {
  title: string;
}`);
    const result = editPropertyDefinition(src, {
      kind: 'source',
      source: `interface Props {\n  title: string\n`,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('syntax');
  });
});
