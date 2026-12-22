import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import { collectRules } from '../../electron-renderer/features/style-panel/lib/css'
import { compareCascade } from '../../electron-renderer/features/style-panel/lib/cascade'
import type { MatchedRule, RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import {
  ELEMENT_STYLESHEET_REL,
  commitBrokenClassMove,
  commitElementClassEdit,
  commitSeveralElementEdits,
  commitStyleText,
  elementOverrideNote,
  oneStyleEdit,
  pairSheetUndo,
  styleWriteTarget,
} from '../../electron-renderer/features/style-panel/lib/cascadeWrite'
import { isElementClass } from '../../shared/elementClass.ts'
import { breakpointDefsFrom, mediaParamsForBreakpoint } from '../../electron-renderer/features/style-panel/lib/native-styles'
import { resolveStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { StyleRegion } from '../../electron-renderer/features/style-panel/lib/types'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
const BASE = bp('desktop')
const TABLET = bp('tablet')
const ELEMENT = '.ace-8oo2erj1'

function layerOf(root: ReturnType<typeof postcss.parse>, selector: string): string | null {
  let found: string | null = null
  let seen = false
  root.walkRules((rule) => {
    if (rule.selector !== selector) return
    seen = true
    let parent = rule.parent
    while (parent && parent.type !== 'root') {
      if (parent.type === 'atrule' && parent.name === 'layer' && parent.nodes) found = parent.params
      parent = parent.parent
    }
  })
  if (!seen) throw new Error(`missing ${selector}`)
  return found
}

function insideMedia(root: ReturnType<typeof postcss.parse>, selector: string): string | null {
  let params: string | null = null
  root.walkRules((rule) => {
    if (rule.selector !== selector) return
    let parent = rule.parent
    while (parent && parent.type !== 'root') {
      if (parent.type === 'atrule' && parent.name === 'media') params = parent.params
      parent = parent.parent
    }
  })
  return params
}

function decl(root: ReturnType<typeof postcss.parse>, selector: string, prop: string): string | undefined {
  let value: string | undefined
  root.walkRules((rule) => {
    if (rule.selector !== selector) return
    rule.each((node) => {
      if (node.type === 'decl' && node.prop === prop) value = node.value
    })
  })
  return value
}

describe('commitStyleText', () => {
  test('an element class is written unlayered', () => {
    const css = commitStyleText({
      css: '',
      selector: ELEMENT,
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
    })
    const root = postcss.parse(css)
    expect(layerOf(root, ELEMENT)).toBeNull()
    expect(css.includes('@layer ac.shared {')).toBe(false)
    expect(decl(root, ELEMENT, 'color')).toBe('red')
    expect(css).toContain('@layer ac.reset, ac.framework, ac.theme, ac.shared;')
  })

  test('a shared class state at a breakpoint lands in ac.shared inside that media', () => {
    const media = mediaParamsForBreakpoint(TABLET, DEFAULT_DEFS)
    const css = commitStyleText({
      css: '',
      selector: '.card',
      state: ':hover',
      breakpoint: TABLET,
      prop: 'color',
      value: { value: 'blue', important: false },
      defs: DEFAULT_DEFS,
    })
    const root = postcss.parse(css)
    expect(layerOf(root, '.card:hover')).toBe('ac.shared')
    expect(insideMedia(root, '.card:hover')).toBe(media)
    expect(decl(root, '.card:hover', 'color')).toBe('blue')
  })

  test('a shared nest lands inside ac.shared', () => {
    const css = commitStyleText({
      css: '',
      selector: '.parent',
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      nest: [
        { kind: 'selector', selector: '.parent' },
        { kind: 'selector', selector: '&:hover' },
      ],
    })
    const root = postcss.parse(css)
    expect(layerOf(root, '&:hover')).toBe('ac.shared')
    let parentSelector = ''
    root.walkRules((rule) => {
      if (rule.selector === '&:hover' && rule.parent?.type === 'rule') parentSelector = rule.parent.selector
    })
    expect(parentSelector).toBe('.parent')
    expect(decl(root, '&:hover', 'color')).toBe('red')
  })

  test('hand-authored rules stay unlayered when a different shared class is edited', () => {
    const css = commitStyleText({
      css: 'h1 { color: green; }\n.hand { padding: 1px; }',
      selector: '.card',
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'blue', important: false },
      defs: DEFAULT_DEFS,
    })
    const root = postcss.parse(css)
    expect(decl(root, 'h1', 'color')).toBe('green')
    expect(decl(root, '.hand', 'padding')).toBe('1px')
    expect(layerOf(root, 'h1')).toBeNull()
    expect(layerOf(root, '.hand')).toBeNull()
    expect(layerOf(root, '.card')).toBe('ac.shared')
    expect(decl(root, '.card', 'color')).toBe('blue')
  })

  test('an element-class edit does not need the user sheet', () => {
    const css = commitStyleText({
      css: '',
      selector: ELEMENT,
      state: '',
      breakpoint: BASE,
      prop: 'margin',
      value: { value: '0', important: false },
      defs: DEFAULT_DEFS,
    })
    expect(decl(postcss.parse(css), ELEMENT, 'margin')).toBe('0')
    expect(ELEMENT_STYLESHEET_REL).toBe('src/styles/elements.css')
    expect(styleWriteTarget(ELEMENT)).toBe('element')
    expect(styleWriteTarget('.card')).toBe('shared')
    expect(styleWriteTarget('.card:hover')).toBe('shared')
  })
})

describe('commitElementClassEdit', () => {
  test('the first committed edit mints an ace- class into the element stylesheet', () => {
    const result = commitElementClassEdit({
      css: '',
      classes: ['card'],
      taken: new Set(['card']),
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      live: false,
    })
    expect(result.minted).toMatch(/^ace-/)
    if (!result.minted) throw new Error('expected a minted class')
    expect(isElementClass(result.minted)).toBe(true)
    expect(result.selector).toBe(`.${result.minted}`)
    const root = postcss.parse(result.css)
    expect(layerOf(root, result.selector)).toBeNull()
    expect(decl(root, result.selector, 'color')).toBe('red')
    expect(result.css).not.toContain('.card')
  })

  test('an atom- name stays a shared class and the edit mints an ace- class into that state', () => {
    const result = commitElementClassEdit({
      css: '.atom-k3m9p2 { color: blue; }',
      classes: ['atom-k3m9p2'],
      taken: new Set(['atom-k3m9p2']),
      state: ':hover',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      live: false,
    })
    if (!result.minted) throw new Error('expected a minted class')
    expect(isElementClass(result.minted)).toBe(true)
    expect(result.selector).toBe(`.${result.minted}:hover`)
    const root = postcss.parse(result.css)
    expect(decl(root, result.selector, 'color')).toBe('red')
    expect(decl(root, '.atom-k3m9p2', 'color')).toBe('blue')
    expect(layerOf(root, result.selector)).toBeNull()
  })

  test('a live preview mints nothing and leaves the stylesheet', () => {
    const css = 'h1 { color: green; }'
    const result = commitElementClassEdit({
      css,
      classes: ['card', 'atom-k3m9p2'],
      taken: new Set(['card']),
      state: ':hover',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      live: true,
    })
    expect(result.minted).toBeNull()
    expect(result.selector).toBe('')
    expect(result.css).toBe(css)
  })

  test('an element that already has an element class writes that class and mints nothing', () => {
    const result = commitElementClassEdit({
      css: '',
      classes: ['card', 'ace-8oo2erj1'],
      taken: new Set(['card', 'ace-8oo2erj1']),
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      live: false,
    })
    expect(result.minted).toBeNull()
    expect(result.selector).toBe(ELEMENT)
    expect(decl(postcss.parse(result.css), ELEMENT, 'color')).toBe('red')
  })

  test('one undo restores the class and the rule', async () => {
    const calls: string[] = []
    const step = oneStyleEdit(
      {
        label: 'Add class',
        undo: () => { calls.push('class') },
        redo: () => { calls.push('class-redo') },
      },
      {
        undo: () => { calls.push('rule') },
        redo: () => { calls.push('rule-redo') },
      },
    )
    expect(step.label).toBe('Edit styles')
    await step.undo()
    expect(calls).toEqual(['class', 'rule'])
    calls.length = 0
    await step.redo()
    expect(calls).toEqual(['class-redo', 'rule-redo'])
  })

  test('a hand-broken class mints a fresh element class and does not write that name', () => {
    const result = commitElementClassEdit({
      css: '',
      classes: ['hero-title'],
      taken: new Set(['hero-title']),
      state: '',
      breakpoint: BASE,
      prop: 'color',
      value: { value: 'red', important: false },
      defs: DEFAULT_DEFS,
      live: false,
    })
    expect(result.minted).toMatch(/^ace-/)
    if (!result.minted) throw new Error('expected a minted class')
    expect(isElementClass(result.minted)).toBe(true)
    expect(result.selector).toBe(`.${result.minted}`)
    expect(result.css).not.toContain('.hero-title')
    expect(decl(postcss.parse(result.css), result.selector, 'color')).toBe('red')
  })
})

describe('commitBrokenClassMove', () => {
  const elementCss = [
    '.ace-8oo2erj1 { color: green; }',
    '.ace-8oo2erj1.hero-title { color: orange; }',
    'h1 { margin: 0; }',
    '.ace-8oo2erj2 { color: red; &:hover { color: pink; } }',
    '.ace-8oo2erj2:hover { color: blue; }',
    '@media (min-width: 40rem) { .hero-title { font-size: 2rem; } }',
  ].join('\n')
  const surfaceCss = ['.only-in-sheet { color: red; }', '.lone { color: blue; }'].join('\n')

  test('a failing class, its hover, and its media rule move into ac.shared under the same names', () => {
    const result = commitBrokenClassMove({ elementCss, surfaceCss })
    const element = postcss.parse(result.elementCss)
    const surface = postcss.parse(result.surfaceCss)
    expect(result.moved).toEqual(['ace-8oo2erj2', 'hero-title'])
    expect(result.notice).toBe('ace-8oo2erj2 and hero-title are shared classes now.')
    expect(decl(element, '.ace-8oo2erj1', 'color')).toBe('green')
    expect(decl(element, 'h1', 'margin')).toBe('0')
    expect(decl(element, '.ace-8oo2erj1.hero-title', 'color')).toBe('orange')
    expect(element.toString()).not.toContain('.ace-8oo2erj2')
    expect(element.toString()).not.toContain('@media')
    expect(layerOf(surface, '.ace-8oo2erj2')).toBe('ac.shared')
    expect(layerOf(surface, '.ace-8oo2erj2:hover')).toBe('ac.shared')
    expect(layerOf(surface, '.hero-title')).toBe('ac.shared')
    expect(insideMedia(surface, '.hero-title')).toBe('(min-width: 40rem)')
    expect(decl(surface, '.ace-8oo2erj2', 'color')).toBe('red')
    expect(decl(surface, '.ace-8oo2erj2:hover', 'color')).toBe('blue')
    let nested = ''
    surface.walkRules((rule) => {
      if (rule.selector !== '.ace-8oo2erj2') return
      rule.walkRules((inner) => { nested = inner.selector })
    })
    expect(nested).toBe('&:hover')
    expect(layerOf(surface, '.only-in-sheet')).toBeNull()
    expect(decl(surface, '.only-in-sheet', 'color')).toBe('red')
    expect(layerOf(surface, '.lone')).toBeNull()
    expect(decl(surface, '.lone', 'color')).toBe('blue')
    let lone = 0
    surface.walkRules((rule) => { if (rule.selector === '.lone') lone += 1 })
    expect(lone).toBe(1)
    expect(result.surfaceCss).toContain('@layer ac.reset, ac.framework, ac.theme, ac.shared;')
    const again = commitBrokenClassMove({ elementCss: result.elementCss, surfaceCss: result.surfaceCss })
    expect(again.moved).toEqual([])
    expect(again.notice).toBeNull()
    expect(again.elementCss).toBe(result.elementCss)
    expect(again.surfaceCss).toBe(result.surfaceCss)
  })

  test('an existing ac.shared block receives the rule once and keeps its order line', () => {
    const result = commitBrokenClassMove({
      elementCss: '.hero-title { color: blue; }',
      surfaceCss: [
        '@layer ac.reset, ac.framework, ac.theme, ac.shared;',
        '@layer ac.shared { .card { color: black; } }',
        '.only-in-sheet { color: red; }',
      ].join('\n'),
    })
    const surface = postcss.parse(result.surfaceCss)
    expect(result.surfaceCss.match(/@layer ac\.reset/g)).toHaveLength(1)
    expect(layerOf(surface, '.hero-title')).toBe('ac.shared')
    expect(layerOf(surface, '.card')).toBe('ac.shared')
    expect(decl(surface, '.card', 'color')).toBe('black')
    expect(layerOf(surface, '.only-in-sheet')).toBeNull()
    expect(decl(surface, '.only-in-sheet', 'color')).toBe('red')
    expect(result.elementCss).not.toContain('hero-title')
  })

  test('a selector list lets the failing selector leave and a parse failure moves nothing', () => {
    const split = commitBrokenClassMove({
      elementCss: '@media (min-width: 40rem) { .hero-title, .ace-8oo2erj1, h1 { color: red; } }',
      surfaceCss: '',
    })
    expect(split.moved).toEqual(['hero-title'])
    expect(split.notice).toBe('hero-title is a shared class now.')
    expect(split.elementCss).toContain('.ace-8oo2erj1')
    expect(split.elementCss).toContain('h1')
    expect(split.elementCss).not.toContain('.hero-title')
    const surface = postcss.parse(split.surfaceCss)
    expect(layerOf(surface, '.hero-title')).toBe('ac.shared')
    expect(insideMedia(surface, '.hero-title')).toBe('(min-width: 40rem)')
    const broken = '.hero-title { color: '
    const sheet = '.only { color: red }'
    const failed = commitBrokenClassMove({ elementCss: broken, surfaceCss: sheet })
    expect(failed.moved).toEqual([])
    expect(failed.notice).toBeNull()
    expect(failed.elementCss).toBe(broken)
    expect(failed.surfaceCss).toBe(sheet)
  })

  test('media, supports, and container stay with the rule and a layer ancestor does not', () => {
    const result = commitBrokenClassMove({
      elementCss: '@media (min-width: 40rem) { @supports (display: grid) { @layer old { @container (min-width: 20rem) { .hero-title { color: red; } } } } }',
      surfaceCss: '',
    })
    const names: string[] = []
    postcss.parse(result.surfaceCss).walkRules((rule) => {
      if (rule.selector !== '.hero-title') return
      let parent = rule.parent
      while (parent && parent.type !== 'root') {
        if (parent.type === 'atrule') names.push(`${parent.name} ${parent.params}`)
        parent = parent.parent
      }
    })
    expect(names).toEqual([
      'container (min-width: 20rem)',
      'supports (display: grid)',
      'media (min-width: 40rem)',
      'layer ac.shared',
    ])
    expect(result.elementCss).not.toContain('hero-title')
    expect(result.surfaceCss).not.toContain('old')
  })

  test('one undo runs both sheet restores, then both redos', async () => {
    const calls: string[] = []
    const step = pairSheetUndo(
      {
        undo: () => { calls.push('element') },
        redo: () => { calls.push('element-redo') },
      },
      {
        undo: () => { calls.push('surface') },
        redo: () => { calls.push('surface-redo') },
      },
    )
    await step.undo()
    expect(calls).toEqual(['element', 'surface'])
    calls.length = 0
    await step.redo()
    expect(calls).toEqual(['element-redo', 'surface-redo'])
  })
})

function modelFromCss(css: string): RuleModel {
  const root = postcss.parse(css)
  const region: StyleRegion = { start: 0, end: css.length, css, root }
  const rules = collectRules(region, {
    embedKey: 'e',
    embedLabel: 'Styles',
    fromComponent: false,
    componentName: null,
    regionIndex: 0,
    idSeed: 's',
    order: { n: 0 },
  })
  const base: MatchedRule[] = []
  const conditional: MatchedRule[] = []
  for (const rule of rules) {
    const matched: MatchedRule = {
      rule,
      matchedSelectors: rule.selectors,
      kind: rule.atContext.length ? 'at-rule' : 'base',
      conditional: rule.atContext.length > 0,
      label: rule.selectorText,
      declStatus: {},
    }
    ;(matched.conditional ? conditional : base).push(matched)
  }
  return { base, conditional, matchedRuleCount: rules.length }
}

describe('element class beats a shared class state', () => {
  test('unlayered element color wins, and the note jumps to that element in the same state', () => {
    const spec = [0, 1, 0] as const
    expect(compareCascade(
      { important: false, specificity: spec, layer: null },
      { important: false, specificity: spec, layer: 'ac.shared' },
      0,
      1,
    )).toBeLessThan(0)
    expect(compareCascade(
      { important: true, specificity: spec, layer: 'ac.shared' },
      { important: true, specificity: spec, layer: null },
      0,
      1,
    )).toBeLessThan(0)

    const model = modelFromCss(`
      ${ELEMENT} { color: red }
      @layer ac.shared { .card:hover { color: blue } }
    `)
    const color = resolveStyle(model, '', '.card:hover').props.get('color')
    expect(color?.winner.selectorText).toBe(ELEMENT)
    expect(color?.winner.value).toBe('red')
    expect(color?.winner.layer ?? null).toBeNull()
    expect(elementOverrideNote({
      activeSelector: '.card:hover',
      winnerSelector: color?.winner.selectorText ?? '',
      elementClass: 'ace-8oo2erj1',
    })).toEqual({ text: 'Overridden by this element', jump: '.ace-8oo2erj1:hover' })
    expect(elementOverrideNote({
      activeSelector: '.card',
      winnerSelector: ELEMENT,
      elementClass: 'ace-8oo2erj1',
    })).toBeNull()
    expect(elementOverrideNote({
      activeSelector: '.card:hover',
      winnerSelector: '.other',
      elementClass: 'ace-8oo2erj1',
    })).toBeNull()
  })
})

describe('commitSeveralElementEdits', () => {
  const color = { prop: 'color', value: { value: 'red', important: false } }

  test('one stylesheet holds each selected element rule, and a missing class is minted there', () => {
    const result = commitSeveralElementEdits({
      css: '',
      elements: [
        { nodeId: 'a', classes: ['card', 'ace-8oo2erj1'] },
        { nodeId: 'b', classes: ['card'] },
      ],
      taken: new Set(['card', 'ace-8oo2erj1']),
      state: ':hover',
      breakpoint: BASE,
      props: [color],
      defs: DEFAULT_DEFS,
      live: false,
    })
    expect(result.changed).toBe(true)
    expect(result.writes).toHaveLength(2)
    expect(result.writes[0]).toEqual({ nodeId: 'a', minted: null, selector: `${ELEMENT}:hover` })
    const minted = result.writes[1]?.minted
    if (!minted) throw new Error('expected the second element to be minted')
    expect(isElementClass(minted)).toBe(true)
    expect(minted).not.toBe('ace-8oo2erj1')
    expect(result.writes[1]?.selector).toBe(`.${minted}:hover`)
    const root = postcss.parse(result.css)
    expect(decl(root, `${ELEMENT}:hover`, 'color')).toBe('red')
    expect(decl(root, `.${minted}:hover`, 'color')).toBe('red')
    expect(layerOf(root, `${ELEMENT}:hover`)).toBeNull()
    expect(layerOf(root, `.${minted}:hover`)).toBeNull()
    expect(result.css).not.toContain('.card')
  })

  test('a repeated commit of the same values changes nothing', () => {
    const first = commitSeveralElementEdits({
      css: '',
      elements: [
        { nodeId: 'a', classes: ['card'] },
        { nodeId: 'b', classes: ['card'] },
      ],
      taken: new Set(['card']),
      state: '',
      breakpoint: BASE,
      props: [color],
      defs: DEFAULT_DEFS,
      live: false,
    })
    const mintedA = first.writes[0]?.minted
    const mintedB = first.writes[1]?.minted
    if (!mintedA || !mintedB) throw new Error('expected both elements to be minted')
    const again = commitSeveralElementEdits({
      css: first.css,
      elements: [
        { nodeId: 'a', classes: ['card', mintedA] },
        { nodeId: 'b', classes: ['card', mintedB] },
      ],
      taken: new Set(['card', mintedA, mintedB]),
      state: '',
      breakpoint: BASE,
      props: [color],
      defs: DEFAULT_DEFS,
      live: false,
    })
    expect(again.changed).toBe(false)
    expect(again.css).toBe(first.css)
    expect(again.writes.map((write) => write.minted)).toEqual([null, null])
  })

  test('a live preview mints nothing and leaves the stylesheet', () => {
    const css = `${ELEMENT} { color: red }`
    const result = commitSeveralElementEdits({
      css,
      elements: [
        { nodeId: 'a', classes: ['card'] },
        { nodeId: 'b', classes: [] },
      ],
      taken: new Set(['card']),
      state: '',
      breakpoint: BASE,
      props: [color],
      defs: DEFAULT_DEFS,
      live: true,
    })
    expect(result.changed).toBe(false)
    expect(result.writes).toEqual([])
    expect(result.css).toBe(css)
  })
})
