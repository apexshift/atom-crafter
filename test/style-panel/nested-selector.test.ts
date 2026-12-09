// A nested selector typed on Add a selector stays CSS nesting on the style surface.
// The chip's identity is the nest path, not the flat selector combining `&` produces.

import postcss, { type Root } from 'postcss'
import { describe, expect, test } from 'vitest'
import { collectRules, chooseTypedSelector } from '../../electron-renderer/features/style-panel/lib/css'
import { formatNestSource, nestKey, nestPathsEqual } from '../../electron-renderer/features/style-panel/lib/nest-identity'
import { listMatchedSelectors, resolveStyle, selectorKey } from '../../electron-renderer/features/style-panel/lib/resolved'
import type { MatchedRule, RuleModel } from '../../electron-renderer/features/style-panel/lib/cascade'
import {
  modelEditContext,
  writeModelEdit,
  writeModelValue,
  writeNestModelValue,
} from '../../electron-renderer/features/style-panel/lib/style-model'
import { routeCreateWrite } from '../../electron-renderer/features/style-panel/lib/style-write'
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'
import type { StyleRegion } from '../../electron-renderer/features/style-panel/lib/types'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
const BASE = bp('desktop')

function ruleFacts(root: Root): Array<{ selector: string; parent: string | null; props: Record<string, string> }> {
  const out: Array<{ selector: string; parent: string | null; props: Record<string, string> }> = []
  root.walkRules((rule) => {
    const props: Record<string, string> = {}
    rule.each((node) => {
      if (node.type === 'decl') props[node.prop] = node.value
    })
    const parent = rule.parent
    out.push({
      selector: rule.selector,
      parent: parent?.type === 'rule' ? parent.selector : null,
      props,
    })
  })
  return out
}

function chipsFrom(root: Root) {
  const region: StyleRegion = { start: 0, end: 0, css: root.toString(), root }
  const rules = collectRules(region, {
    embedKey: 'e',
    embedLabel: 'Styles',
    fromComponent: false,
    componentName: null,
    regionIndex: 0,
    idSeed: 's',
    order: { n: 0 },
  })
  const matched: MatchedRule[] = rules.map((rule) => ({
    rule,
    matchedSelectors: rule.selectors,
    kind: rule.atContext.length ? 'at-rule' : 'base',
    conditional: rule.atContext.length > 0,
    label: rule.selectorText,
    declStatus: {},
  }))
  const model: RuleModel = { base: matched.filter((m) => !m.conditional), conditional: matched.filter((m) => m.conditional), matchedRuleCount: matched.length }
  return { model, chips: listMatchedSelectors(model, '') }
}

describe('nested selector', () => {
  test('a typed nest stays nested, and a flat selector stays flat', () => {
    const root = postcss.parse('')
    writeModelValue(root, '.card', BASE, '', 'color', { value: 'black', important: false }, DEFAULT_DEFS)
    const previous = root.toString()

    const refused = chooseTypedSelector('.parent { &:hover')
    expect(refused.kind).toBe('refuse')
    expect(root.toString()).toBe(previous)

    const typed = chooseTypedSelector('.parent { &:hover }')
    expect(typed.kind).toBe('nest')
    if (typed.kind !== 'nest') return
    expect(formatNestSource(typed.path)).toBe('.parent { &:hover }')
    writeNestModelValue(root, typed.path, BASE, 'color', { value: 'red', important: false }, DEFAULT_DEFS)

    const nested = ruleFacts(root).find((rule) => rule.selector === '&:hover')
    expect(nested?.parent).toBe('.parent')
    expect(nested?.props.color).toBe('red')
    expect(ruleFacts(root).some((rule) => rule.selector === '.parent:hover')).toBe(false)

    const first = chipsFrom(root)
    const nestChip = first.chips.find((chip) => chip.nest && nestPathsEqual(chip.nest, typed.path))
    expect(nestChip?.display ?? nestChip?.text).toBe('.parent { &:hover }')
    expect(nestChip?.key).toBe(nestKey(typed.path))
    expect(nestChip?.key).not.toBe(selectorKey('.parent:hover'))

    const selected = resolveStyle(first.model, '', typed.selector, undefined, typed.path).selectedRule
    expect(selected?.node.selector).toBe('&:hover')
    const ctx = selected ? modelEditContext(selected, DEFAULT_DEFS) : null
    expect(ctx?.nest && nestPathsEqual(ctx.nest, typed.path)).toBe(true)
    if (!ctx) return
    writeModelEdit(ctx, 'margin', { value: '0', important: false }, DEFAULT_DEFS)

    const afterEdit = ruleFacts(root).find((rule) => rule.selector === '&:hover')
    expect(afterEdit?.parent).toBe('.parent')
    expect(afterEdit?.props).toEqual({ color: 'red', margin: '0' })
    expect(ruleFacts(root).some((rule) => rule.selector === '.parent:hover')).toBe(false)

    const picked = chooseTypedSelector('.parent { &:hover }')
    expect(picked.kind).toBe('nest')
    if (picked.kind !== 'nest') return
    expect(nestPathsEqual(picked.path, typed.path)).toBe(true)
    const stillNested = resolveStyle(chipsFrom(root).model, '', picked.selector, undefined, picked.path).selectedRule
    expect(stillNested?.node.selector).toBe('&:hover')

    writeModelValue(root, '.parent', BASE, ':hover', 'background', { value: 'blue', important: false }, DEFAULT_DEFS)
    const facts = ruleFacts(root)
    expect(facts.some((rule) => rule.selector === '&:hover' && rule.parent === '.parent' && rule.props.color === 'red')).toBe(true)
    expect(facts.some((rule) => rule.selector === '.parent:hover' && rule.parent === null && rule.props.background === 'blue')).toBe(true)

    const both = chipsFrom(root)
    const nestIdentity = both.chips.find((chip) => chip.key === nestKey(typed.path))
    const flatIdentity = both.chips.find((chip) => chip.key === selectorKey('.parent:hover'))
    expect(nestIdentity?.display ?? nestIdentity?.text).toBe('.parent { &:hover }')
    expect(flatIdentity?.text).toBe('.parent:hover')
    expect(nestIdentity?.key).not.toBe(flatIdentity?.key)

    const nestRule = resolveStyle(both.model, '', '.parent:hover', undefined, typed.path).selectedRule
    const flatRule = resolveStyle(both.model, '', '.parent:hover').selectedRule
    expect(nestRule?.node.selector).toBe('&:hover')
    expect(flatRule?.node.selector).toBe('.parent:hover')

    for (const suffix of [':hover', ':focus', ':active', '::before', '::after']) {
      expect(chooseTypedSelector(`.parent${suffix}`).kind).toBe('flat')
    }
    const preset = chooseTypedSelector('.parent:focus')
    expect(preset.kind).toBe('flat')
    if (preset.kind !== 'flat') return
    const route = routeCreateWrite({ selector: preset.selector, breakpoint: BASE, typedNested: false })
    expect(route.path).toBe('model')
    if (route.path !== 'model') return
    writeModelValue(root, route.selector, route.breakpoint, route.state, 'outline', { value: 'none', important: false }, DEFAULT_DEFS)
    const focus = ruleFacts(root).find((rule) => rule.selector === '.parent:focus')
    expect(focus?.parent).toBeNull()
    expect(focus?.props.outline).toBe('none')
    expect(ruleFacts(root).some((rule) => rule.selector === '&:focus')).toBe(false)

    expect(ruleFacts(root).find((rule) => rule.selector === '.card')?.props.color).toBe('black')
    expect(root.toString()).toContain('color: black')
  })
})
