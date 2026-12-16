// @vitest-environment node
import { describe, expect, test } from 'vitest';
import { applyElementClassEdit, type Stylesheet } from '../../engine/page/elementClassEdit.ts';
import type { ElementNode } from '../../engine/page/node.ts';
import { page } from '../helpers/pageModel.ts';

const ELEMENT = 'src/styles/elements.css';
const SURFACE = 'src/styles/site.css';
const OTHER = 'src/styles/extra.css';

function h1(className: string): ElementNode {
  return {
    id: 'a',
    kind: 'element',
    name: 'h1',
    props: { class: { type: 'string', value: className } },
    children: [],
  };
}

function className(node: ElementNode): string {
  const prop = node.props?.['class'];
  return prop?.type === 'string' ? prop.value : '';
}

describe('settle broken element classes', () => {
  test('one call moves the class, names it, and leaves the page class and the other sheet', () => {
    const model = page([h1('hero-title ace-8oo2erj1')]);
    const other: Stylesheet = { path: OTHER, css: 'body { margin: 0; }\n' };
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: '.hero-title { color: red; }\n.ace-8oo2erj1 { color: green; }\n' },
      { path: SURFACE, css: '.only-in-sheet { color: blue; }\n' },
      other,
    ];
    const result = applyElementClassEdit({
      model,
      stylesheets,
      edit: { type: 'settle-broken-classes', surface: SURFACE },
    });
    expect(result.model).toBe(model);
    const node = result.model.nodes[0];
    expect(node?.kind).toBe('element');
    if (node?.kind !== 'element') throw new Error('expected an element');
    expect(className(node)).toBe('hero-title ace-8oo2erj1');
    expect(result.notice).toBe('hero-title is a shared class now.');
    expect(result.nodeId).toBeNull();
    expect(result.stylesheets[0]?.css).not.toContain('.hero-title');
    expect(result.stylesheets[0]?.css).toContain('.ace-8oo2erj1');
    expect(result.stylesheets[1]?.css).toContain('.hero-title');
    expect(result.stylesheets[1]?.css).toContain('@layer ac.shared');
    expect(result.stylesheets[2]).toBe(other);
    expect(stylesheets[0]?.css).toContain('.hero-title');
  });

  test('a sheet of passing element classes returns the same stylesheets and no notice', () => {
    const model = page([h1('ace-8oo2erj1')]);
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: '.ace-8oo2erj1 { color: green; }\nh1 { margin: 0; }\n' },
      { path: SURFACE, css: '.only-in-sheet { color: red; }\n' },
      { path: OTHER, css: 'body { margin: 0; }\n' },
    ];
    const result = applyElementClassEdit({
      model,
      stylesheets,
      edit: { type: 'settle-broken-classes', surface: SURFACE },
    });
    expect(result.stylesheets).toBe(stylesheets);
    expect(result.notice).toBeNull();
    expect(result.model).toBe(model);
    expect(result.nodeId).toBeNull();
  });

  test('a missing sheet or the element path itself changes nothing', () => {
    const model = page([h1('hero-title')]);
    const stylesheets: Stylesheet[] = [
      { path: ELEMENT, css: '.hero-title { color: red; }\n' },
      { path: OTHER, css: 'body { margin: 0; }\n' },
    ];
    const missing = applyElementClassEdit({
      model,
      stylesheets,
      edit: { type: 'settle-broken-classes', surface: SURFACE },
    });
    expect(missing.stylesheets).toBe(stylesheets);
    expect(missing.notice).toBeNull();
    const same = applyElementClassEdit({
      model,
      stylesheets,
      edit: { type: 'settle-broken-classes', surface: ELEMENT },
    });
    expect(same.stylesheets).toBe(stylesheets);
    expect(same.notice).toBeNull();
    expect(same.model).toBe(model);
  });
});
