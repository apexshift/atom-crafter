import postcss, { AtRule, Rule, type ChildNode, type Container, type Document, type Root } from 'postcss'
import { describe, expect, test } from 'vitest'
import {
  createNestedRule,
  createRuleAtRoot,
  createRuleInMedia,
  createRuleInQuery,
  ensureNestPath,
  ensureQueryBlock,
  parseRegion,
} from '../../electron-renderer/features/style-panel/lib/css'
import { inWriteScope } from '../../electron-renderer/features/style-panel/lib/css-layers'
import { modelEditContext, writeModelEdit, writeModelValue } from '../../electron-renderer/features/style-panel/lib/style-model'
import { breakpointDefsFrom, mediaParamsForBreakpoint } from '../../electron-renderer/features/style-panel/lib/native-styles'
import type { ParsedRule, StyleRegion } from '../../electron-renderer/features/style-panel/lib/types'
import { CSS_LAYER_ORDER_LINE } from '../../shared/cssLayers'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
const BASE = bp('desktop')
const TABLET = bp('tablet')
const TABLET_MEDIA = `@media ${mediaParamsForBreakpoint(TABLET, DEFS)}`
const SHARED = '@layer ac.shared'
const red = { value: 'red', important: false }

function regionOf(css: string): StyleRegion & { root: Root } {
  const region: StyleRegion = { start: 0, end: css.length, css, root: null }
  const root = parseRegion(region)
  if (!root) throw new Error(`unparseable fixture: ${css}`)
  return { ...region, root }
}

function rulesNamed(root: Root, selector: string): Rule[] {
  const found: Rule[] = []
  root.walkRules((rule) => { if (rule.selector === selector) found.push(rule) })
  return found
}

function wrappers(node: ChildNode): string[] {
  const chain: string[] = []
  let parent: Container | Document | undefined = node.parent
  while (parent && parent.type !== 'root') {
    if (parent instanceof AtRule) chain.unshift(`@${parent.name} ${parent.params}`)
    else if (parent instanceof Rule) chain.unshift(parent.selector)
    parent = parent.parent
  }
  return chain
}

function onlyRule(root: Root, selector: string): Rule {
  const [rule, ...rest] = rulesNamed(root, selector)
  if (!rule || rest.length) throw new Error(`expected one ${selector} rule`)
  return rule
}

function wrappersOf(root: Root, selector: string): string[][] {
  return rulesNamed(root, selector).map(wrappers)
}

function count(text: string, needle: string): number {
  return text.split(needle).length - 1
}

function parsedRule(rule: Rule): ParsedRule {
  return {
    ruleId: '',
    order: 0,
    embedKey: '',
    embedLabel: '',
    fromComponent: false,
    componentName: null,
    regionIndex: 0,
    node: rule,
    selectorText: rule.selector,
    declarations: [],
    atContext: [],
    layer: null,
    selectors: [],
  }
}

const LAYERED = `${CSS_LAYER_ORDER_LINE}\n`

describe('a layered stylesheet', () => {
  test('a base edit of a shared class lands inside @layer ac.shared', () => {
    const { root } = regionOf(LAYERED)
    writeModelValue(root, '.card', BASE, '', 'color', red, DEFS)
    expect(wrappersOf(root, '.card')).toEqual([[SHARED]])
  })

  test('a :hover edit lands inside @layer ac.shared', () => {
    const { root } = regionOf(LAYERED)
    writeModelValue(root, '.card', BASE, ':hover', 'color', red, DEFS)
    expect(wrappersOf(root, '.card:hover')).toEqual([[SHARED]])
  })

  test('a breakpoint edit lands in its @media inside @layer ac.shared', () => {
    const { root } = regionOf(LAYERED)
    writeModelValue(root, '.card', TABLET, '', 'color', red, DEFS)
    expect(wrappersOf(root, '.card')).toEqual([[SHARED, TABLET_MEDIA]])
  })

  test('a complex selector written outside the model lands inside @layer ac.shared', () => {
    const region = regionOf(LAYERED)
    createRuleAtRoot(region, '.card .title', 'color', 'red', false)
    createRuleInMedia(region, mediaParamsForBreakpoint(TABLET, DEFS) ?? '', '.card .title', 'color', 'red', false)
    createRuleInQuery(region, '@container (width < 40em)', '.card .title', 'color', 'red', false)
    createNestedRule(region, [{ kind: 'selector', selector: '.hero' }, { kind: 'selector', selector: '.lede' }], 'color', 'red', false)
    expect(wrappersOf(region.root, '.card .title')).toEqual([
      [SHARED],
      [SHARED, TABLET_MEDIA],
      [SHARED, '@container (width < 40em)'],
    ])
    expect(wrappersOf(region.root, '.lede')).toEqual([[SHARED, '.hero']])
  })

  test('an empty query added before any property lands inside @layer ac.shared', () => {
    const region = regionOf(LAYERED)
    ensureQueryBlock(region, '@container (width < 40em)')
    ensureNestPath(region, [{ kind: 'selector', selector: '.hero' }, { kind: 'atrule', name: 'container', params: '(width < 30em)' }])
    const queries: Array<[string, string[]]> = []
    region.root.walkAtRules('container', (at) => { queries.push([at.params, wrappers(at)]) })
    expect(queries).toEqual([
      ['(width < 40em)', [SHARED]],
      ['(width < 30em)', [SHARED, '.hero']],
    ])
  })

  test('a model rule inside the layer is edited again as a model rule', () => {
    const { root } = regionOf(LAYERED)
    writeModelValue(root, '.card', TABLET, '', 'color', red, DEFS)
    const ctx = modelEditContext(parsedRule(onlyRule(root, '.card')), DEFS)
    expect(ctx).toMatchObject({ selector: '.card', breakpoint: TABLET, state: '' })
    if (!ctx) return
    writeModelEdit(ctx, 'color', { value: 'blue', important: false }, DEFS)
    expect(rulesNamed(root, '.card').map((r) => r.nodes.map(String))).toEqual([['color: blue']])
  })

  test('repeated edits keep one order line and one ac.shared block right after it', () => {
    const region = regionOf(`/* site */\n${CSS_LAYER_ORDER_LINE}\n\n.hand { color: blue; }\n`)
    for (const color of ['red', 'green']) {
      writeModelValue(region.root, '.card', BASE, '', 'color', { value: color, important: false }, DEFS)
      writeModelValue(region.root, '.card', BASE, ':hover', 'color', { value: color, important: false }, DEFS)
      writeModelValue(region.root, '.card', TABLET, '', 'color', { value: color, important: false }, DEFS)
      createRuleAtRoot(region, '.card .title', 'color', color, false)
      createRuleInQuery(region, '@container (width < 40em)', '.card .title', 'color', color, false)
    }
    const css = region.root.toString()
    expect(count(css, '@layer ac.reset')).toBe(1)
    expect(count(css, '@layer ac.shared')).toBe(1)
    expect(region.root.nodes.map((node) => node.type === 'atrule' ? `@${node.name} ${node.params}` : node.type)).toEqual([
      'comment',
      CSS_LAYER_ORDER_LINE.slice(0, -1),
      SHARED,
      'rule',
    ])
    expect(wrappersOf(region.root, '.hand')).toEqual([[]])
  })

  test('the order line is recognised whatever its whitespace', () => {
    const region = regionOf('@layer   ac.reset,ac.framework,\n  ac.theme ,ac.shared ;\n')
    createRuleAtRoot(region, '.card .title', 'color', 'red', false)
    expect(wrappersOf(region.root, '.card .title')).toEqual([[SHARED]])
  })

  test('a hand-written rule outside the layer is neither claimed nor edited through the model', () => {
    const { root } = regionOf(`${LAYERED}\n.card { color: blue; }\n`)
    writeModelValue(root, '.card', BASE, '', 'color', red, DEFS)
    expect(wrappersOf(root, '.card')).toEqual([[SHARED], []])
    expect(root.toString()).toContain('.card { color: blue; }')
    const outside = rulesNamed(root, '.card').find((rule) => rule.parent?.type === 'root')
    expect(outside && modelEditContext(parsedRule(outside), DEFS)).toBeNull()
  })

  test('only a query block inside the layer is a write target', () => {
    const { root } = regionOf(`${LAYERED}\n@container (width < 40em) { .a { color: blue; } }\n@layer ac.shared { @container (width < 40em) { .b { color: blue; } } }\n`)
    const blocks: AtRule[] = []
    root.walkAtRules('container', (at) => { blocks.push(at) })
    expect(blocks.map(inWriteScope)).toEqual([false, true])
  })
})

describe('an unlayered stylesheet', () => {
  const HAND = '.hand {\n  color: blue;\n}\n'

  function writeEverything(region: StyleRegion & { root: Root }) {
    writeModelValue(region.root, '.card', BASE, '', 'color', red, DEFS)
    writeModelValue(region.root, '.card', BASE, ':hover', 'color', red, DEFS)
    writeModelValue(region.root, '.card', TABLET, '', 'color', red, DEFS)
    createRuleAtRoot(region, '.card .title', 'color', 'red', false)
    createRuleInQuery(region, '@container (width < 40em)', '.card .title', 'color', 'red', false)
    createNestedRule(region, [{ kind: 'selector', selector: '.hero' }, { kind: 'selector', selector: '.lede' }], 'color', 'red', false)
  }

  test('gets the same unlayered writes as before', () => {
    const region = regionOf(HAND)
    writeEverything(region)
    expect(region.root.toString()).toBe([
      '.hand {',
      '  color: blue;',
      '}',
      '/* atomcrafter:model */',
      '.card {',
      '  color: red;',
      '}',
      '.card:hover {',
      '  color: red;',
      '}',
      '@media (max-width: 991px) {',
      '  .card {',
      '    color: red;',
      '  }',
      '}',
      '/* /atomcrafter:model */',
      '.card .title {',
      '  color: red;',
      '}',
      '@container (width < 40em) {',
      '  .card .title {',
      '    color: red;',
      '  }',
      '}',
      '.hero {',
      '  .lede {',
      '    color: red;',
      '  }',
      '}',
      '',
    ].join('\n'))
  })

  test('an order line that is not the first rule leaves the stylesheet unlayered', () => {
    const region = regionOf(`${HAND}${CSS_LAYER_ORDER_LINE}\n`)
    createRuleAtRoot(region, '.card .title', 'color', 'red', false)
    expect(wrappersOf(region.root, '.card .title')).toEqual([[]])
    expect(count(region.root.toString(), '@layer ac.shared')).toBe(0)
  })

  test('an empty stylesheet stays unlayered', () => {
    const { root } = regionOf('')
    writeModelValue(root, '.card', BASE, '', 'color', red, DEFS)
    expect(root.toString()).not.toContain('@layer')
    expect(postcss.parse(root.toString()).nodes.map((node) => node.type)).toEqual(['comment', 'rule', 'comment'])
  })
})
