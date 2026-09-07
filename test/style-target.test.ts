// What the style panel matches selectors against.
// Ported from test/style-target.js — uses Vitest jsdom.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { resolveTarget } from '../src/style-panel/lib/webflow.ts';
import { setHost, onHostChange, getHost } from '../src/style-panel/lib/host.ts';
import { matchSelectorList } from '../src/style-panel/lib/selectors.ts';
import { defaultSelectorTokens, tokensToSelector } from '../src/style-panel/lib/element-tokens.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};

describe('style-target — layout, component instance, no canvas', () => {
  beforeAll(() => {
    (window as any).avb = {};
    setHost({ nodes: [], projectPath: '/project', files: [], astroFiles: [] } as any);
  });

  const node = {
    id: 'layout',
    kind: 'component',
    name: 'BaseLayout',
    props: { class: { type: 'string', value: 'theme-dark' } },
    children: [],
  };
  const scan = {
    parentByKey: new Map(),
    childrenByKey: new Map(),
    elementByKey: new Map([['layout', node]]),
    embeds: [],
    inComponentContext: false,
  };
  const answer = (identity: unknown) => ({ answer: { identity, matched: {} }, askedFor: new Map() });
  const matches = async (target: any, selector: string) => (await matchSelectorList(selector, target))[0].matched;

  test('a layout matches the tag the page rendered', async () => {
    const { target, rootSnapshot } = await resolveTarget(
      node,
      scan as any,
      answer({ tag: 'html', id: null, classes: ['theme-dark'], attributes: { lang: 'en' } }) as any
    );
    check('the header reads the rendered tag', rootSnapshot.tag === 'html', rootSnapshot.tag);
    const seen = await target.view.snapshot(target.rootKey);
    check('and so does the matcher', seen?.tag === 'html', JSON.stringify(seen?.tag));
    check('a type selector targets it', await matches(target, 'html'));
    check(':root targets it', await matches(target, ':root'));
    check('tag and class together target it', await matches(target, 'html.theme-dark'));
    check('the class alone still does', await matches(target, '.theme-dark'));
    check('an attribute selector still does', await matches(target, '[class*="theme-"]'));
    const both = await matchSelectorList(':root, [class*="theme-"]', target);
    check('every selector in a group is judged', both.every((r) => r.matched), JSON.stringify(both));
    check('and a tag it does not have does not', !(await matches(target, 'body')));
    check(':root does not match a nested element', !(await matches(target, 'body :root')));
  });

  test('a component instance matches by what it renders', async () => {
    const section = { id: 'n1', kind: 'component', name: 'Section', props: {}, children: [] };
    const sectionScan = { ...scan, elementByKey: new Map([['n1', section]]) };
    const { target } = await resolveTarget(
      section,
      sectionScan as any,
      answer({ tag: 'section', id: null, classes: ['section'], attributes: {} }) as any
    );
    check('a component instance matches by what it renders', await matches(target, 'section.section'));
    check('and by the tag alone', await matches(target, 'section'));
    check('but not by another tag', !(await matches(target, 'div')));
  });

  test('with no canvas the source is all there is', async () => {
    const { target } = await resolveTarget(node, scan as any, null);
    const seen = await target.view.snapshot(target.rootKey);
    check('with no answer the snapshot is the source one', seen?.tag == null, JSON.stringify(seen?.tag));
    check('an unverifiable tag selector does not match', !(await matches(target, 'html')));
    check('the classes it does know still match', await matches(target, '.theme-dark'));
  });

  test('the panel hears about undo', async () => {
    const settle = () => Promise.resolve().then(() => {});
    let notified = 0;
    const off = onHostChange(() => { notified += 1; });
    const before = getHost().historyTick;
    check('the host carries a history tick', typeof before === 'number', typeof before);
    setHost({ historyTick: before + 1 });
    check('it reads back at once', getHost().historyTick === before + 1, `${getHost().historyTick}`);
    check('without calling anyone mid-render', notified === 0, `${notified} notifications`);
    await settle();
    check('moving it notifies', notified === 1, `${notified} notifications`);
    const after = notified;
    setHost({ historyTick: before + 1 });
    await settle();
    check('setting the same value again says nothing', notified === after, `${notified} vs ${after}, tick=${getHost().historyTick}`);
    const beforeOff = notified;
    off();
    setHost({ historyTick: before + 2 });
    await settle();
    check('and nothing after unsubscribing', notified === beforeOff, `${notified} vs ${beforeOff}`);
  });

  test('what a newly selected element is styled through', () => {
    const tag = (name: string) => ({ name: `tag:${name}`, label: name, kind: 'tag' });
    const cls = (name: string) => ({ name: `class:${name}`, label: name, kind: 'class' });
    const attr = (name: string) => ({ name: `attr:${name}`, label: name, kind: 'attribute' });
    const target = (tokens: any[]) => tokensToSelector(defaultSelectorTokens(tokens), tokens);

    const lumos = [tag('div'), cls('layout'), cls('card'), cls('theme-dark'), cls('flex-grow'), cls('theme-brand')];
    check(
      'an element with five classes is styled through the first',
      target(lumos) === '.layout',
      target(lumos)
    );
    check('one class is that class', target([tag('div'), cls('hero')]) === '.hero', target([tag('div'), cls('hero')]));
    check(
      'a combo is never the default — it takes picking one',
      !target(lumos).includes('.card'),
      target(lumos)
    );

    const dataOnly = [tag('section'), attr('data-theme'), attr('data-variant')];
    check('no classes falls to the last data attribute', target(dataOnly) === '[data-variant]', target(dataOnly));
    check('and then to the tag', target([tag('section')]) === 'section', target([tag('section')]));
    check('nothing at all targets nothing', target([]) === '', JSON.stringify(target([])));

    const noTag = [cls('card_component'), cls('is-featured')];
    check('a tagless element still targets its first class', target(noTag) === '.card_component', target(noTag));

    const editor = fs.readFileSync(path.join(ROOT, 'src', 'style-panel', 'EmbedEditor.tsx'), 'utf8');
    check('the panel defaults through it', /const next = defaultSelectorTokens\(tokens\)/.test(editor));
    check(
      'and the upgrade still searches every class',
      /const primaryStyled = tokens[\s\S]{0,120}kind === 'class'/.test(editor)
    );
  });
});
