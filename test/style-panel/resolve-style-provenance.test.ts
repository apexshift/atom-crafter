// #800 — resolveStyle blue / orange / inherited provenance table.
// Blue = picked selector sets it here; orange other-selector ≠ inherited-from-wider.

import { describe, expect, test } from 'vitest'
import { collectRules, extractStyleRegions, parseRegion } from '../../electron-renderer/features/style-panel/lib/css'
import type { MatchedRule, RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import { resolveStyle } from '../../electron-renderer/features/style-panel/lib/resolved'
import { chipInLayerView, scopeForSelector, selectorForScope } from '../../electron-renderer/features/style-panel/lib/selectors'
import { orangeProvenanceNote } from '../../electron-renderer/features/style-panel/components/PropertyLabelTip'

function modelFromCss(css: string): RuleModel {
  const [region] = extractStyleRegions(`<style>${css}</style>`)
  parseRegion(region)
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

describe('resolveStyle provenance (#800)', () => {
  test('picked selector at Base is selected (blue), not inherited', () => {
    const model = modelFromCss('.hero { color: red }')
    const { props } = resolveStyle(model, '', '.hero')
    const color = props.get('color')
    expect(color?.source).toBe('selected')
    expect(color?.winner.inherited).toBe(false)
    expect(color?.winner.isSelected).toBe(true)
  })

  test('another selector at the same context is other (orange), not inherited', () => {
    const model = modelFromCss('.hero { color: red }\n.parent .hero { color: blue }')
    const { props } = resolveStyle(model, '', '.hero')
    const color = props.get('color')
    // .parent .hero wins the cascade; picked .hero still contributes as selected when it sets color —
    // here both set color; picked .hero is selected source if its rule matches.
    // Force other-selector: only the parent rule sets width.
    const widthModel = modelFromCss('.other { width: 10px }\n.hero { color: red }')
    const width = resolveStyle(widthModel, '', '.hero').props.get('width')
    expect(width?.source).toBe('other')
    expect(width?.winner.inherited).not.toBe(true)
    expect(width?.winner.isSelected).toBe(false)
    expect(orangeProvenanceNote(width?.contributors)).toMatch(/another selector/i)
    expect(orangeProvenanceNote(width?.contributors)).not.toMatch(/Inherited/i)
    expect(color?.source).toBe('selected')
  })

  test('value from Base while viewing a media query is inherited orange', () => {
    const model = modelFromCss(`
.hero { width: 100px }
@media (max-width: 991px) {
  .hero { color: blue }
}
`)
    const mediaKey = model.conditional[0]?.rule.atContext.join(' › ') ?? ''
    expect(mediaKey).toMatch(/@media/)
    const { props } = resolveStyle(model, mediaKey, '.hero')
    const width = props.get('width')
    expect(width?.source).toBe('other')
    expect(width?.winner.inherited).toBe(true)
    expect(width?.winner.inheritedFrom).toBe('Base')
    expect(width?.winner.isSelected).toBe(false)
    expect(orangeProvenanceNote(width?.contributors)).toMatch(/Inherited from Base/i)
    expect(orangeProvenanceNote(width?.contributors)).not.toMatch(/another selector/i)

    const color = props.get('color')
    expect(color?.source).toBe('selected')
    expect(color?.winner.inherited).toBe(false)
  })

  test('override at the media query wins over inherited Base', () => {
    const model = modelFromCss(`
.hero { width: 100px }
@media (max-width: 991px) {
  .hero { width: 50px }
}
`)
    const mediaKey = model.conditional[0]?.rule.atContext.join(' › ') ?? ''
    const { props } = resolveStyle(model, mediaKey, '.hero')
    const width = props.get('width')
    expect(width?.source).toBe('selected')
    expect(width?.selectedValue?.value).toBe('50px')
    expect(width?.winner.value).toBe('50px')
    expect(width?.contributors.some((c) => c.inherited && c.value === '100px')).toBe(true)
  })
})

describe('pseudo-element scope', () => {
  test('the open scope appends ::before or ::after, and the other pseudo switches the layer', () => {
    expect(selectorForScope('.hero', 'before')).toBe('.hero::before')
    expect(selectorForScope('.hero:hover', 'before')).toBe('.hero:hover::before')
    expect(selectorForScope('.hero::before', 'before')).toBe('.hero::before')
    expect(selectorForScope('.hero::after', 'before')).toBe('.hero::before')
    expect(selectorForScope('.hero::before', null)).toBe('.hero')
    expect(selectorForScope('.hero::marker', null)).toBe('.hero::marker')
    expect(scopeForSelector('.hero::after', 'before')).toBe('after')
    expect(scopeForSelector('.hero', 'before')).toBe('before')
    expect(chipInLayerView('.hero::before', '.hero')).toBe(false)
    expect(chipInLayerView('.hero::before', '.hero::before')).toBe(true)
    expect(chipInLayerView('.hero', '.hero')).toBe(true)

    const model = modelFromCss('.hero { color: red }\n.hero::before { color: blue }')
    const element = resolveStyle(model, '', '.hero')
    const box = resolveStyle(model, '', selectorForScope('.hero', 'before'))
    expect(element.props.get('color')?.winner.value).toBe('red')
    expect(box.props.get('color')?.winner.value).toBe('blue')
    expect(box.props.get('color')?.winner.selectorText).toBe('.hero::before')
  })
})
