// Find, inside a code block.
// Ported from test/code-search.js — uses Vitest jsdom + the real stylesheet.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import postcss, { type Rule, type Declaration } from 'postcss';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
describe('code-search — find, inside a code block', () => {
  const searchSrc = read('node_modules/@codemirror/search/dist/index.js');
  const panelSrc = searchSrc.slice(
    searchSrc.indexOf('class SearchPanel'),
    searchSrc.indexOf('commit()', searchSrc.indexOf('class SearchPanel'))
  );
  const controlNames = [...new Set([
    ...[...panelSrc.matchAll(/name: "([a-zA-Z]+)"/g)].map((m) => m[1]),
    ...[...panelSrc.matchAll(/button\("([a-zA-Z]+)"/g)].map((m) => m[1]),
  ])];

  const MIRROR: Record<string, string> = {
    search: '<input class="cm-textfield" name="search" main-field="true">',
    replace: '<input class="cm-textfield" name="replace">',
    case: '<label><input type="checkbox" name="case">match case</label>',
    re: '<label><input type="checkbox" name="re">regexp</label>',
    word: '<label><input type="checkbox" name="word">by word</label>',
    next: '<button class="cm-button" name="next">next</button>',
    prev: '<button class="cm-button" name="prev">previous</button>',
    select: '<button class="cm-button" name="select">all</button>',
    replaceAll: '<button class="cm-button" name="replaceAll">replace all</button>',
    close: '<button name="close">×</button>',
  };

  beforeAll(() => {
    document.body.innerHTML = `<div class="cm-editor cm-dark">
  <div class="cm-scroller"><div class="cm-content"><div class="cm-line">
    a <span class="cm-searchMatch">hit</span> and
    <span class="cm-searchMatch cm-searchMatch-selected">this one</span>
  </div></div></div>
  <div class="cm-panels cm-panels-top"></div>
  <div class="cm-panels cm-panels-bottom"><div class="cm-panel cm-search">
    ${MIRROR.search}
    ${MIRROR.next}${MIRROR.prev}${MIRROR.select}
    <label><input type="checkbox" name="case" checked>match case</label>
    ${MIRROR.re}${MIRROR.word}
    <br>
    ${MIRROR.replace}
    <button class="cm-button" name="replace">replace</button>
    ${MIRROR.replaceAll}
    ${MIRROR.close}
  </div></div>
</div>`;
  });

  afterAll(() => {
    document.body.innerHTML = '';
  });

  test('the panel is still built out of named controls we style', () => {
    expect(controlNames.length >= 8, ['the panel is still built out of named controls', controlNames.join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    const missing = controlNames.filter((name) => !(name in MIRROR));
    expect(missing.length === 0, ['and every one of them is a control this styling knows about', `unstyled: ${missing.join(', ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('our stylesheet lands on the real panel DOM', () => {
    const sheet = postcss.parse(read('src/styles.css'));
    const panelRules: Rule[] = [];
    const narrowRules: Rule[] = [];
    sheet.walkRules((rule) => {
      if (!/\.cm-panel|\.cm-panels|\.cm-search/.test(rule.selector)) return;
      const parent = rule.parent;
      const inContainer = parent?.type === 'atrule' && parent instanceof postcss.AtRule && parent.name === 'container';
      (inContainer ? narrowRules : panelRules).push(rule);
    });

    expect(panelRules.length > 10, ['the panel has styling of its own', `${panelRules.length} rules`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(narrowRules.length > 0, ['including a compact form for narrow editors', `${narrowRules.length} rules`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const queryableForm = (selector: string) =>
      selector
        .replace(/::[a-z-]+$/, '')
        .replace(/:(hover|focus-visible|focus|active)\b/g, '')
        .replace(/:has\(\s*\)/g, ':has(*)');
    const dead: string[] = [];
    for (const rule of [...panelRules, ...narrowRules]) {
      for (const selector of rule.selectors) {
        let hit = false;
        try { hit = document.querySelectorAll(queryableForm(selector)).length > 0; } catch { hit = false; }
        if (!hit) dead.push(selector);
      }
    }
    expect(dead.length === 0, ['and no rule is written against a panel that no longer exists', dead.join('\n    ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const covered = (el: Element) =>
      [...panelRules, ...narrowRules].some((rule) =>
        rule.selectors.some((selector: string) => {
          try { return [...document.querySelectorAll(queryableForm(selector))].includes(el); } catch { return false; }
        })
      );
    const q = (sel: string) => document.querySelector(sel);
    for (const [what, sel] of [
      ['the query field', '.cm-search input[name=search]'],
      ['the replace field', '.cm-search input[name=replace]'],
      ['find next', '.cm-search [name=next]'],
      ['find previous', '.cm-search [name=prev]'],
      ['select all', '.cm-search [name=select]'],
      ['replace', '.cm-search [name=replace].cm-button'],
      ['replace all', '.cm-search [name=replaceAll]'],
      ['close', '.cm-search [name=close]'],
      ['the match-case toggle', '.cm-search label:has([name=case])'],
      ['the regexp toggle', '.cm-search label:has([name=re])'],
      ['the whole-word toggle', '.cm-search label:has([name=word])'],
    ] satisfies [string, string][]) {
      const el = q(sel);
      expect(!!el && covered(el!), [`${what} is styled`, sel].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    const brRule = panelRules.find((rule) => /\bbr\b/.test(rule.selector));
    expect(!!brRule && /flex-basis:\s*100%/.test(brRule.toString()), ['the row break is given a row to break', brRule?.toString()].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    const fieldRules = panelRules.filter((rule) => /input(\.cm-textfield|\[name=["']?search["']?\])/.test(rule.selector));
    const shorthand = fieldRules.filter((rule) => rule.some((decl) => decl instanceof postcss.Declaration && decl.prop === 'background'));
    expect(shorthand.length === 0, ['nothing paints over the query field with the background shorthand', shorthand.map((r) => r.selector).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(fieldRules.some((rule) => rule.some((decl) => decl instanceof postcss.Declaration && decl.prop === 'background-image' && /svg/.test(decl.value))), ['and the field carries a magnifier', fieldRules.map((r) => r.selector).join(', ')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });

  test('find opens at the top and match colours live in the editor theme', () => {
    const sheet = postcss.parse(read('src/styles.css'));
    const panelRules: Rule[] = [];
    sheet.walkRules((rule) => {
      if (!/\.cm-panel|\.cm-panels|\.cm-search/.test(rule.selector)) return;
      const parent = rule.parent;
      const inContainer = parent?.type === 'atrule' && parent instanceof postcss.AtRule && parent.name === 'container';
      if (!inContainer) panelRules.push(rule);
    });
    for (const [what, file] of [
      ['the app editor', 'src/ui/CodeEditor.tsx'],
    ] satisfies [string, string][]) {
      expect(/search\(\{\s*top:\s*true\s*\}\)/.test(read(file)), [`${what} opens find at the top`, file].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    expect(
      /indentWithTab/.test(read('src/ui/CodeEditor.tsx')),
      'Tab indents in the code dock / CodeWindow rather than moving focus'
    ).toBe(true);
    expect(panelRules.some((rule) => /cm-panels-top/.test(rule.selector) && /border-bottom/.test(rule.toString())), ['and the top panel is the one the divider goes under', 'a panel at the top needs its line below it, not above'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const [what, file] of [
      ['the app editor', 'src/ui/CodeEditor.tsx'],
    ] satisfies [string, string][]) {
      const src = read(file);
      expect(/'\.cm-searchMatch'/.test(src), [`${what} themes its search matches`, file].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(/cm-searchMatch-selected/.test(src), [`${what} marks the current match apart`, file].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
    const appTheme = read('src/ui/CodeEditor.tsx');
    expect(/cm-searchMatch-selected[\s\S]{0,220}outline:/.test(appTheme), ['and the current match is a ring, not another wash over the selection', 'two translucent fills over each other came out a muddy third colour'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!/\.cm-searchMatch/.test(read('src/styles.css')), ['the search-match colours are not left to a stylesheet, where they would tie', 'styles.css sets .cm-searchMatch — a base theme ties with it'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
