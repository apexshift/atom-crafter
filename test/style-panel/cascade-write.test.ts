import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import { collectRules } from '../../electron-renderer/features/style-panel/lib/css'
import { compareCascade } from '../../electron-renderer/features/style-panel/lib/cascade'
import type { MatchedRule, RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import {
  ELEMENT_STYLESHEET_REL,
  commitStyleText,
  elementOverrideNote,
  styleWriteTarget,
} from '../../electron-renderer/features/style-panel/lib/cascadeWrite'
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
