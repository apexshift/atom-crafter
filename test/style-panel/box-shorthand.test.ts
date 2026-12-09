import { describe, expect, it } from 'vitest'
import postcss, { type Rule } from 'postcss'
import { collectRules, extractStyleRegions, parseRegion } from '../../electron-renderer/features/style-panel/lib/css'
import { resolveStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import { clearBoxSides, setBoxSide } from '../../electron-renderer/features/style-panel/lib/box-shorthand'

// #763 — a box shorthand (`padding`, `margin`, `inset`) read as 0 on every side:
// the panel reads the side longhands, and nothing split the shorthand into them.

function resolveCss(css: string, selector = '.a') {
  const [region] = extractStyleRegions(`<style>${css}</style>`)
  parseRegion(region)
  const rules = collectRules(region, {
    embedKey: 'e', embedLabel: 'e', fromComponent: false, componentName: null,
    regionIndex: 0, idSeed: 's', order: { n: 0 },
  })
  const model: RuleModel = {
    base: rules.map((rule) => ({
      rule, matchedSelectors: rule.selectors, kind: 'base', conditional: false,
      label: rule.selectorText, declStatus: {},
    })),
    conditional: [],
    matchedRuleCount: rules.length,
  }
  const { props } = resolveStyle(model, '', selector)
  return (prop: string) => props.get(prop)?.selectedValue?.value
}

describe('reading a box shorthand', () => {
  it('splits var() sides out of a two-value padding', () => {
    const read = resolveCss('.a { padding: var(--space-2) var(--space-4); }')
    expect(['top', 'right', 'bottom', 'left'].map((s) => read(`padding-${s}`)))
      .toEqual(['var(--space-2)', 'var(--space-4)', 'var(--space-2)', 'var(--space-4)'])
  })
})

describe('reading a box shorthand alongside longhands', () => {
  it('lets a longhand after the shorthand win its side', () => {
    const read = resolveCss('.a { margin: 1rem; margin-top: var(--space-8); }')
    expect(read('margin-top')).toBe('var(--space-8)')
    expect(read('margin-left')).toBe('1rem')
  })

  it('lets the shorthand win over a longhand written before it', () => {
    const read = resolveCss('.a { padding-top: 4px; padding: 1px 2px 3px; }')
    expect(['top', 'right', 'bottom', 'left'].map((s) => read(`padding-${s}`)))
      .toEqual(['1px', '2px', '3px', '2px'])
  })

  it('splits inset into top/right/bottom/left', () => {
    const read = resolveCss('.a { inset: 0 auto auto var(--gutter); }')
    expect(['top', 'right', 'bottom', 'left'].map(read)).toEqual(['0', 'auto', 'auto', 'var(--gutter)'])
  })
})

const ruleOf = (css: string): Rule => {
  const first = postcss.parse(css).first
  if (first?.type !== 'rule') throw new Error('expected a rule')
  return first
}
const body = (rule: Rule) => rule.nodes.map(String).join('; ')

describe('editing one side of a box shorthand', () => {
  it('rewrites that side inside the shorthand', () => {
    const rule = ruleOf('.a { padding: var(--space-2) var(--space-4); }')
    expect(setBoxSide(rule, 'padding-left', 'var(--space-1)', false)).toBe(true)
    expect(body(rule)).toBe('padding: var(--space-2) var(--space-4) var(--space-2) var(--space-1)')
  })

  it('grows a short shorthand only as far as the new side needs', () => {
    const rule = ruleOf('.a { margin: 1px 2px; }')
    setBoxSide(rule, 'margin-bottom', '3px', false)
    expect(body(rule)).toBe('margin: 1px 2px 3px')
  })

  it('leaves the write to a longhand when a longhand decides the side', () => {
    const rule = ruleOf('.a { padding: 1px; padding-top: 2px; }')
    expect(setBoxSide(rule, 'padding-top', '3px', false)).toBe(false)
    expect(body(rule)).toBe('padding: 1px; padding-top: 2px')
  })

  it('leaves the write to a longhand when !important differs', () => {
    const rule = ruleOf('.a { padding: 1px; }')
    expect(setBoxSide(rule, 'padding-top', '3px', true)).toBe(false)
  })

  it('clears one side by splitting the other three into longhands', () => {
    const rule = ruleOf('.a { color: red; padding: var(--space-2) var(--space-4); gap: 0; }')
    expect(clearBoxSides(rule, ['padding-top'])).toEqual(['padding-top'])
    expect(body(rule)).toBe(
      'color: red; padding-right: var(--space-4); padding-bottom: var(--space-2); padding-left: var(--space-4); gap: 0',
    )
  })

  it('removes the shorthand when every side is cleared', () => {
    const rule = ruleOf('.a { margin: 0 auto; }')
    clearBoxSides(rule, ['margin-top', 'margin-right', 'margin-bottom', 'margin-left'])
    expect(rule.nodes).toHaveLength(0)
  })
})

describe('review follow-ups', () => {
  it('reads a lone var() as all four sides', () => {
    const read = resolveCss('.a { padding: var(--space-3); }')
    expect(['top', 'right', 'bottom', 'left'].map((s) => read(`padding-${s}`))).toEqual(Array(4).fill('var(--space-3)'))
  })

  it('lets an !important longhand beat a later shorthand', () => {
    const read = resolveCss('.a { padding-top: 1px !important; padding: 2px; }')
    expect(read('padding-top')).toBe('1px')
    expect(read('padding-left')).toBe('2px')
    const rule = ruleOf('.a { padding-top: 1px !important; padding: 2px; }')
    expect(setBoxSide(rule, 'padding-top', '5px', true)).toBe(false)
  })

  it('setting every side in turn to one value collapses to that value (Shift-drag)', () => {
    const rule = ruleOf('.a { padding: var(--space-2) var(--space-4); }')
    for (const side of ['top', 'right', 'bottom', 'left']) setBoxSide(rule, `padding-${side}`, '1.13rem', false)
    expect(body(rule)).toBe('padding: 1.13rem')
  })

  it('keeps !important on the longhands a clear leaves behind', () => {
    const rule = ruleOf('.a { margin: 1px 2px !important; }')
    clearBoxSides(rule, ['margin-top'])
    expect(body(rule)).toBe('margin-right: 2px !important; margin-bottom: 1px !important; margin-left: 2px !important')
  })
})
