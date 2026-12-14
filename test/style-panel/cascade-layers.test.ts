import { describe, expect, test } from 'vitest'
import { collectRules, extractStyleRegions, parseRegion } from '../../electron-renderer/features/style-panel/lib/css'
import { compareCascade, type MatchedRule, type RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import { resolveStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import { overrideOf } from '../../electron-renderer/features/style-panel/lib/overridden-by'

const ELEMENT = 'ace-k3f9q28b'

const decl = (layer: string | null, specificity: [number, number, number] = [0, 1, 0], important = false) =>
  ({ important, specificity, layer })

const winner = (a: ReturnType<typeof decl>, b: ReturnType<typeof decl>, aOrder = 0, bOrder = 1) =>
  (compareCascade(a, b, aOrder, bOrder) < 0 ? 'a' : 'b')

function modelFromCss(...sheets: string[]): RuleModel {
  const order = { n: 0 }
  const rules = sheets.flatMap((css, index) => {
    const [region] = extractStyleRegions(`<style>${css}</style>`)
    if (!region) throw new Error('no style region')
    parseRegion(region)
    return collectRules(region, {
      embedKey: `sheet${index}`,
      embedLabel: `sheet${index}.css`,
      fromComponent: false,
      componentName: null,
      regionIndex: 0,
      idSeed: `s${index}`,
      order,
    })
  })
  const base: MatchedRule[] = []
  const conditional: MatchedRule[] = []
  for (const rule of rules) {
    const matched: MatchedRule = {
      rule,
      matchedSelectors: rule.selectors,
      kind: 'base',
      conditional: false,
      label: rule.selectorText,
      declStatus: {},
    }
    ;(rule.atContext.length ? conditional : base).push(matched)
  }
  return { base, conditional, matchedRuleCount: rules.length }
}

describe('compareCascade ranks cascade layers', () => {
  test('an unlayered declaration beats ac.shared whatever the specificity or order', () => {
    expect(winner(decl(null, [0, 1, 0]), decl('ac.shared', [1, 2, 0]), 0, 1)).toBe('a')
    expect(winner(decl('ac.shared', [1, 2, 0]), decl(null, [0, 1, 0]), 1, 0)).toBe('b')
  })

  test('a later ac layer beats an earlier one', () => {
    expect(winner(decl('ac.framework', [0, 3, 0]), decl('ac.shared', [0, 1, 0]), 1, 0)).toBe('b')
    expect(winner(decl('ac.reset'), decl('ac.theme'))).toBe('b')
  })

  test('a layer outside the ac order ranks below ac.reset', () => {
    expect(winner(decl('vendor', [0, 2, 0]), decl('ac.reset', [0, 1, 0]), 1, 0)).toBe('b')
  })

  test('!important reverses the layer order', () => {
    expect(winner(decl(null, [0, 1, 0], true), decl('ac.shared', [0, 1, 0], true), 1, 0)).toBe('b')
    expect(winner(decl('ac.framework', [0, 1, 0], true), decl('ac.shared', [0, 1, 0], true))).toBe('a')
  })

  test('!important still beats a normal declaration in any layer', () => {
    expect(winner(decl('ac.reset', [0, 0, 1], true), decl(null, [1, 0, 0]))).toBe('a')
  })

  test('the same layer falls back to specificity, then order', () => {
    expect(winner(decl('ac.shared', [0, 2, 0]), decl('ac.shared', [0, 1, 0]))).toBe('a')
    expect(winner(decl('ac.shared'), decl('ac.shared'))).toBe('b')
  })
})

describe('the resolved style reads the layer a rule sits in', () => {
  const elements = `.${ELEMENT}:hover { color: blue }`

  test('a layered shared state loses to an earlier unlayered element-class state', () => {
    const model = modelFromCss(elements, `@layer ac.reset, ac.framework, ac.theme, ac.shared;\n@layer ac.shared { .card:hover { color: red } }`)
    const color = resolveStyle(model, '', '.card:hover').props.get('color')
    expect(color?.winner.value).toBe('blue')
    expect(color?.overridden).toBe(true)
  })

  test('a nested @layer ac { @layer shared } is ac.shared', () => {
    const model = modelFromCss(`@layer ac { @layer shared { .card:hover { color: red } } @layer reset { .card:hover { color: green } } }`)
    expect(resolveStyle(model, '', '.card:hover').props.get('color')?.winner.value).toBe('red')
    const layered = modelFromCss(elements, `@layer ac { @layer shared { .card:hover { color: red } } }`)
    expect(resolveStyle(layered, '', '.card:hover').props.get('color')?.winner.value).toBe('blue')
  })

  test('an anonymous layer is still layered', () => {
    const model = modelFromCss(`.card { color: blue }`, `@layer { .card.is-open { color: red } }`)
    expect(resolveStyle(model, '', '.card').props.get('color')?.winner.value).toBe('blue')
  })

  test('without layers the more specific selector still wins', () => {
    const model = modelFromCss(`.card.is-open { color: red }`, `.card { color: blue }`)
    expect(resolveStyle(model, '', '.card').props.get('color')?.winner.value).toBe('red')
  })
})

describe('the override names its winner', () => {
  const shared = `@layer ac.reset, ac.framework, ac.theme, ac.shared;\n@layer ac.shared { .card:hover { color: red } }`

  test('an element-class winner says Overridden by this element and jumps to its state', () => {
    const model = modelFromCss(`.${ELEMENT}:hover { color: blue }`, shared)
    const override = overrideOf(resolveStyle(model, '', '.card:hover').props.get('color'))
    expect(override).toEqual({ byElement: true, label: 'Overridden by this element', jumpTo: `.${ELEMENT}:hover` })
  })

  test('an element-class base value hiding a shared state still jumps to the element class state', () => {
    const model = modelFromCss(`.${ELEMENT} { color: blue }`, shared)
    expect(overrideOf(resolveStyle(model, '', '.card:hover').props.get('color'))?.jumpTo).toBe(`.${ELEMENT}:hover`)
  })

  test('any other winner is named by its selector', () => {
    const model = modelFromCss(`.card { color: blue }\n.card.is-open { color: red }`)
    expect(overrideOf(resolveStyle(model, '', '.card').props.get('color'))).toEqual({
      byElement: false,
      label: 'Overridden by .card.is-open',
      jumpTo: '.card.is-open',
    })
  })

  test('a value nobody overrides has no override', () => {
    const model = modelFromCss(`.card { color: blue }`)
    expect(overrideOf(resolveStyle(model, '', '.card').props.get('color'))).toBeNull()
  })
})
