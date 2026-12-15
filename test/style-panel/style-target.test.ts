// What the style panel matches selectors against.
// Ported from test/style-target.js — uses Vitest jsdom.

import { vi } from 'vitest';
import { resolveTarget, type StyleScan, type CanvasAsk, type CanvasIdentity } from '../../electron-renderer/features/style-panel/lib/embed-sources.ts';
import { fakeHostReader } from '../helpers/fakeHostReader';
import { matchSelectorList, type MatchTarget } from '../../electron-renderer/features/style-panel/lib/selectors.ts';
import { defaultSelectorTokens, PENDING_ELEMENT_TOKEN, tokensToSelector } from '../../electron-renderer/features/style-panel/lib/element-tokens.ts';
import type { ClassToken } from '../../electron-renderer/features/style-panel/components/ClassPicker.tsx';

describe('style-target — layout, component instance, no canvas', () => {
  beforeAll(() => {
    vi.stubGlobal('bridge', {});
  });

  const host = fakeHostReader({ projectPath: '/project' });

  const node = {
    id: 'layout',
    kind: 'component',
    name: 'BaseLayout',
    props: { class: { type: 'string', value: 'theme-dark' } },
    children: [],
  };
  const scan: StyleScan = {
    parentByKey: new Map(),
    childrenByKey: new Map(),
    elementByKey: new Map([['layout', node]]),
    embeds: [],
    inComponentContext: false,
  };
  const answer = (identity: CanvasIdentity | null): CanvasAsk => ({ answer: { identity, matched: {} }, askedFor: new Map() });
  const matches = async (target: MatchTarget, selector: string) => (await matchSelectorList(selector, target))[0].matched;

  test('a layout matches the tag the page rendered', async () => {
    const { target, rootSnapshot } = await resolveTarget(
      host,
      node,
      scan,
      answer({ tag: 'html', id: null, classes: ['theme-dark'], attributes: { lang: 'en' } })
    );
    expect(rootSnapshot.tag === 'html', ['the header reads the rendered tag', rootSnapshot.tag].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const seen = await target.view.snapshot(target.rootKey);
    expect(seen?.tag === 'html', ['and so does the matcher', JSON.stringify(seen?.tag)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(await matches(target, 'html'), 'a type selector targets it').toBe(true);
    expect(await matches(target, ':root'), ':root targets it').toBe(true);
    expect(await matches(target, 'html.theme-dark'), 'tag and class together target it').toBe(true);
    expect(await matches(target, '.theme-dark'), 'the class alone still does').toBe(true);
    expect(await matches(target, '[class*="theme-"]'), 'an attribute selector still does').toBe(true);
    const both = await matchSelectorList(':root, [class*="theme-"]', target);
    expect(both.every((r) => r.matched), ['every selector in a group is judged', JSON.stringify(both)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(await matches(target, 'body')), 'and a tag it does not have does not').toBe(true);
    expect(!(await matches(target, 'body :root')), ':root does not match a nested element').toBe(true);
  });

  test('a component instance matches by what it renders', async () => {
    const section = { id: 'n1', kind: 'component', name: 'Section', props: {}, children: [] };
    const sectionScan: StyleScan = { ...scan, elementByKey: new Map([['n1', section]]) };
    const { target } = await resolveTarget(
      host,
      section,
      sectionScan,
      answer({ tag: 'section', id: null, classes: ['section'], attributes: {} })
    );
    expect(await matches(target, 'section.section'), 'a component instance matches by what it renders').toBe(true);
    expect(await matches(target, 'section'), 'and by the tag alone').toBe(true);
    expect(!(await matches(target, 'div')), 'but not by another tag').toBe(true);
  });

  test('with no canvas the source is all there is', async () => {
    const { target } = await resolveTarget(host, node, scan, null);
    const seen = await target.view.snapshot(target.rootKey);
    expect(seen?.tag == null, ['with no answer the snapshot is the source one', JSON.stringify(seen?.tag)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(await matches(target, 'html')), 'an unverifiable tag selector does not match').toBe(true);
    expect(await matches(target, '.theme-dark'), 'the classes it does know still match').toBe(true);
  });

  test('what a newly selected element is styled through', () => {
    const tag = (name: string): ClassToken => ({ name: `tag:${name}`, label: name, kind: 'tag' });
    const cls = (name: string): ClassToken => ({ name: `class:${name}`, label: name, kind: 'class' });
    const target = (tokens: ClassToken[]) => tokensToSelector(defaultSelectorTokens(tokens), tokens);

    const lumos = [tag('div'), cls('layout'), cls('card'), cls('theme-dark'), cls('flex-grow'), cls('theme-brand')];
    expect(defaultSelectorTokens(lumos)).toEqual([PENDING_ELEMENT_TOKEN]);
    expect(target(lumos)).toBe('');
    expect(target([tag('div'), cls('hero'), cls('ace-8oo2erj1')])).toBe('.ace-8oo2erj1');
    expect(target([tag('section')])).toBe('');
    expect(target([])).toBe('');
  });
});
