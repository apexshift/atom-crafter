// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { acceptsClass, spreadsRest } from '../../engine/astro/classProp.ts';

const component = (frontmatter: string) => `---\n${frontmatter}\n---\n<div class="card"><slot /></div>\n`;

describe('which components accept class', () => {
  test('a component that destructures class from Astro.props accepts it', () => {
    expect(acceptsClass(component(`const { title, class: className } = Astro.props;`))).toBe(true);
  });

  test('an aliased class with a default accepts it', () => {
    expect(acceptsClass(component(`const { class: cls = '' } = Astro.props;`))).toBe(true);
  });

  test('a quoted class key on a typed destructure accepts it', () => {
    expect(acceptsClass(component(`const { 'class': cls, attrs = {} }: Props = Astro.props;`))).toBe(true);
  });

  test('a rest spread accepts it', () => {
    const source = component(`const { title, containerAttrs = {}, ...rest } = Astro.props;`);
    expect(acceptsClass(source)).toBe(true);
    expect(spreadsRest(source)).toBe(true);
  });

  test('a component with neither does not accept it', () => {
    const source = component(`const { title, className } = Astro.props;`);
    expect(acceptsClass(source)).toBe(false);
    expect(spreadsRest(source)).toBe(false);
  });

  test('a class nested inside another destructured prop is not the component class', () => {
    expect(acceptsClass(component(`const { attrs: { class: inner } } = Astro.props;`))).toBe(false);
  });

  test('a class destructured from something other than Astro.props does not count', () => {
    expect(acceptsClass(component(`const { class: cls } = settings;\nconst { title } = Astro.props;`))).toBe(false);
  });
});
