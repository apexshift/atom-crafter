// What the style panel matches selectors against.
// Ported from test/style-target.js — uses Vitest jsdom.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { vi } from 'vitest';
import { resolveTarget, type EmbedScan, type CanvasAsk, type CanvasIdentity } from '../src/style-panel/lib/embed-sources.ts';
import { setHost, onHostChange, getHost } from '../src/style-panel/lib/host.ts';
import { matchSelectorList, type MatchTarget } from '../src/style-panel/lib/selectors.ts';
import { defaultSelectorTokens, tokensToSelector } from '../src/style-panel/lib/element-tokens.ts';
import type { ClassToken } from '../src/style-panel/components/ClassPicker.tsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
describe('style-target — layout, component instance, no canvas', () => {
  beforeAll(() => {
    vi.stubGlobal('bridge', {});
    setHost({ nodes: [], projectPath: '/project', files: [], astroFiles: [] });
  });

  const node = {
    id: 'layout',
    kind: 'component',
    name: 'BaseLayout',
    props: { class: { type: 'string', value: 'theme-dark' } },
    children: [],
  };
  const scan: EmbedScan = {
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
    const sectionScan: EmbedScan = { ...scan, elementByKey: new Map([['n1', section]]) };
    const { target } = await resolveTarget(
      section,
      sectionScan,
      answer({ tag: 'section', id: null, classes: ['section'], attributes: {} })
    );
    expect(await matches(target, 'section.section'), 'a component instance matches by what it renders').toBe(true);
    expect(await matches(target, 'section'), 'and by the tag alone').toBe(true);
    expect(!(await matches(target, 'div')), 'but not by another tag').toBe(true);
  });

  test('with no canvas the source is all there is', async () => {
    const { target } = await resolveTarget(node, scan, null);
    const seen = await target.view.snapshot(target.rootKey);
    expect(seen?.tag == null, ['with no answer the snapshot is the source one', JSON.stringify(seen?.tag)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!(await matches(target, 'html')), 'an unverifiable tag selector does not match').toBe(true);
    expect(await matches(target, '.theme-dark'), 'the classes it does know still match').toBe(true);
  });

  test('the panel hears about undo', async () => {
    const settle = () => Promise.resolve().then(() => {});
    let notified = 0;
    const off = onHostChange(() => { notified += 1; });
    const before = getHost().historyTick;
    expect(typeof before === 'number', ['the host carries a history tick', typeof before].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    setHost({ historyTick: before + 1 });
    expect(getHost().historyTick === before + 1, ['it reads back at once', `${getHost().historyTick}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(notified === 0, ['without calling anyone mid-render', `${notified} notifications`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    await settle();
    expect(notified === 1, ['moving it notifies', `${notified} notifications`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const after = notified;
    setHost({ historyTick: before + 1 });
    await settle();
    expect(notified === after, ['setting the same value again says nothing', `${notified} vs ${after}, tick=${getHost().historyTick}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const beforeOff = notified;
    off();
    setHost({ historyTick: before + 2 });
    await settle();
    expect(notified === beforeOff, ['and nothing after unsubscribing', `${notified} vs ${beforeOff}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('what a newly selected element is styled through', () => {
    const tag = (name: string): ClassToken => ({ name: `tag:${name}`, label: name, kind: 'tag' });
    const cls = (name: string): ClassToken => ({ name: `class:${name}`, label: name, kind: 'class' });
    const attr = (name: string): ClassToken => ({ name: `attr:${name}`, label: name, kind: 'attribute' });
    const target = (tokens: ClassToken[]) => tokensToSelector(defaultSelectorTokens(tokens), tokens);

    const lumos = [tag('div'), cls('layout'), cls('card'), cls('theme-dark'), cls('flex-grow'), cls('theme-brand')];
    expect(target(lumos) === '.layout', ['an element with five classes is styled through the first', target(lumos)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(target([tag('div'), cls('hero')]) === '.hero', ['one class is that class', target([tag('div'), cls('hero')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!target(lumos).includes('.card'), ['a combo is never the default — it takes picking one', target(lumos)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const dataOnly = [tag('section'), attr('data-theme'), attr('data-variant')];
    expect(target(dataOnly) === '[data-variant]', ['no classes falls to the last data attribute', target(dataOnly)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(target([tag('section')]) === 'section', ['and then to the tag', target([tag('section')])].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(target([]) === '', ['nothing at all targets nothing', JSON.stringify(target([]))].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const noTag = [cls('card_component'), cls('is-featured')];
    expect(target(noTag) === '.card_component', ['a tagless element still targets its first class', target(noTag)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const editor = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'EmbedEditor.tsx'), 'utf8');
    expect(/const next = defaultSelectorTokens\(tokens\)/.test(editor), 'the panel defaults through it').toBe(true);
    expect(/const primaryStyled = tokens[\s\S]{0,120}kind === 'class'/.test(editor), 'and the upgrade still searches every class').toBe(true);
  });
});
