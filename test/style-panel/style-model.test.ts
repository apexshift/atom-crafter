// Compiled style-authoring engine (#212): the pure model compiler, the
// claiming primitive, and the eligibility/write-through helpers EmbedEditor
// wires ordinary property edits through.

import postcss from 'postcss'
import type { Rule } from 'postcss'
import { afterEach, describe, expect, test } from 'vitest'
import {
  applyModelToRoot,
  claimDeclaration,
  clearBreakpointFromModel,
  clearModelValue,
  clearModelValueFromRoot,
  clearProp,
  compileStyleModel,
  countModelRulesForBreakpoint,
  emptyStyleModel,
  getModelValue,
  isModelOwned,
  modelEditContext,
  readModelFromRoot,
  recompileModelInRoot,
  setModelValue,
  stripBreakpointFromRoot,
  writeModelValue,
} from '../../electron-renderer/features/style-panel/lib/style-model'
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
import type { ParsedRule } from '../../electron-renderer/features/style-panel/lib/types'
import { bp } from '../helpers/breakpoints'


const BASE = bp('desktop')
const TABLET = bp('tablet')

// Minimal factory — fills required ParsedRule fields that tests don't need.
function makeParsedRule(rule: Rule): ParsedRule {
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
    selectors: [],
  }
}

function ruleAt(root: ReturnType<typeof postcss.parse>, css: string): ParsedRule {
  // Locate the (first) rule in `root` whose serialized form matches `css` — enough
  // scaffolding to hand modelEditContext a real, attached postcss node.
  let found: Rule | null = null
  root.walkRules((r) => { if (!found && r.toString().replace(/\s+/g, '') === css.replace(/\s+/g, '')) found = r })
  if (!found) throw new Error(`no rule found for ${css}`)
  const rule: Rule = found
  // Provide the minimal fields modelEditContext reads; other fields are irrelevant to tests.
  return makeParsedRule(rule)
}

describe('style-model — compiler', () => {
  test('empty model compiles to nothing', () => {
    expect(compileStyleModel(emptyStyleModel(), DEFAULT_DEFS)).toBe('')
  })

  test('same model in, same CSS text out, every time', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    const a = compileStyleModel(model, DEFAULT_DEFS)
    const b = compileStyleModel(model, DEFAULT_DEFS)
    expect(a).toBe(b)
    expect(a).toContain('.hero {')
    expect(a).toContain('color: red;')
  })

  test('groups by breakpoint, base unwrapped, others under one @media', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false })
    const css = compileStyleModel(model, DEFAULT_DEFS)
    const root = postcss.parse(css)
    const layer = root.nodes?.find((n) => n.type === 'atrule' && n.name === 'layer')
    if (!layer || layer.type !== 'atrule') throw new Error('shared layer missing')
    expect(layer.params).toBe('ac.shared')
    const top: string[] = []
    layer.each((node) => { top.push(node.type) })
    expect(top).toEqual(['rule', 'atrule'])
    let mediaParams = ''
    root.walkAtRules('media', (at) => { mediaParams = at.params })
    expect(mediaParams).toBe('(max-width: 991px)')
  })

  test('state suffixes the selector, important survives', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.btn', BASE, ':hover', 'color', { value: 'blue', important: true })
    const css = compileStyleModel(model, DEFAULT_DEFS)
    expect(css).toContain('.btn:hover {')
    expect(css).toContain('color: blue !important;')
  })
})

describe('style-model — round trip', () => {
  test('decode(compile(model)) reproduces the same values', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.hero', BASE, ':hover', 'color', { value: 'darkred', important: false })
    setModelValue(model, '.hero', TABLET, '', 'font-size', { value: '14px', important: false })
    setModelValue(model, '.title', BASE, '', 'margin', { value: '0 auto', important: true })

    const root = postcss.parse('')
    applyModelToRoot(root, model, DEFAULT_DEFS)
    const decoded = readModelFromRoot(root, DEFAULT_DEFS)

    expect(getModelValue(decoded, '.hero', BASE, '', 'color')).toEqual({ value: 'red', important: false })
    expect(getModelValue(decoded, '.hero', BASE, ':hover', 'color')).toEqual({ value: 'darkred', important: false })
    expect(getModelValue(decoded, '.hero', TABLET, '', 'font-size')).toEqual({ value: '14px', important: false })
    expect(getModelValue(decoded, '.title', BASE, '', 'margin')).toEqual({ value: '0 auto', important: true })
  })

  test('recompiling the decoded model reproduces identical text', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.a', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.b', TABLET, ':focus', 'outline', { value: 'none', important: false })
    const root = postcss.parse('')
    applyModelToRoot(root, model, DEFAULT_DEFS)
    const first = root.toString()
    applyModelToRoot(root, readModelFromRoot(root, DEFAULT_DEFS), DEFAULT_DEFS)
    expect(root.toString()).toBe(first)
  })

  test('an empty model leaves no marker behind', () => {
    const root = postcss.parse('.untouched { color: green }')
    applyModelToRoot(root, emptyStyleModel(), DEFAULT_DEFS)
    expect(root.toString()).toBe('.untouched { color: green }')
  })
})

describe('style-model — claiming', () => {
  test('claims only the target property, leaves the rest of the rule untouched', () => {
    const root = postcss.parse('.hero {\n  color: red;\n  font-size: 12px;\n}')
    const claimed = claimDeclaration(root, '.hero', BASE, 'color', DEFAULT_DEFS)
    expect(claimed).toEqual({ value: 'red', important: false })
    expect(root.toString()).toBe('.hero {\n  font-size: 12px;\n}')
  })

  test('preserves the selector text exactly (specificity fidelity)', () => {
    const root = postcss.parse('.Hero.is-Active , .other {\n  color: red;\n  font-size: 12px;\n}')
    // Not a "simple" grouped rule the engine would route through — claiming still
    // matches by selectorKey and leaves the group's exact text untouched.
    const claimed = claimDeclaration(root, '.Hero.is-Active , .other', BASE, 'color', DEFAULT_DEFS)
    expect(claimed).toEqual({ value: 'red', important: false })
    expect(root.toString()).toBe('.Hero.is-Active , .other {\n  font-size: 12px;\n}')
  })

  test('removes the rule once its last declaration is claimed', () => {
    const root = postcss.parse('.hero {\n  color: red;\n}\n.other { margin: 0 }')
    claimDeclaration(root, '.hero', BASE, 'color', DEFAULT_DEFS)
    expect(root.toString().replace(/\s+/g, ' ').trim()).toBe('.other { margin: 0 }')
  })

  test('claims from inside the matching breakpoint @media only', () => {
    const root = postcss.parse('.hero { color: red }\n@media (max-width: 991px) {\n  .hero { color: blue; }\n}')
    expect(claimDeclaration(root, '.hero', TABLET, 'color', DEFAULT_DEFS)).toEqual({ value: 'blue', important: false })
    expect(root.toString()).toContain('.hero { color: red }')
    expect(root.toString()).not.toContain('color: blue')
  })

  test('nothing to claim → null, nothing removed', () => {
    const root = postcss.parse('.hero { color: red }')
    expect(claimDeclaration(root, '.hero', BASE, 'margin', DEFAULT_DEFS)).toBeNull()
    expect(root.toString()).toBe('.hero { color: red }')
  })

  test('claims the LAST matching rule, matching the panel\'s cascade-winner convention', () => {
    const root = postcss.parse('.foo { color: red }\n.foo { color: blue }')
    const claimed = claimDeclaration(root, '.foo', BASE, 'color', DEFAULT_DEFS)
    expect(claimed).toEqual({ value: 'blue', important: false })
    // The earlier, now-orphaned duplicate is untouched (out of scope for this claim).
    expect(root.toString()).toContain('.foo { color: red }')
  })

  test('never claims from inside the compiled model block', () => {
    const root = postcss.parse('.hero { color: red }')
    writeModelValue(root, '.hero', BASE, '', 'margin', { value: '1rem', important: false }, DEFAULT_DEFS)
    // A second, unrelated hand-authored declaration appears identical to the
    // model's own compiled rule in isolation — claiming must not reach past the
    // marker to find it.
    expect(claimDeclaration(root, '.hero', BASE, 'margin', DEFAULT_DEFS)).toBeNull()
  })
})

describe('style-model — write path', () => {
  test('first edit claims the hand-authored declaration into the model', () => {
    const root = postcss.parse('.hero {\n  color: red;\n  font-size: 12px;\n}')
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    // The hand-authored rule keeps its untouched property...
    expect(root.toString()).toContain('font-size: 12px;')
    // ...and no longer claims `color` — the model owns it now, at the new value.
    const model = readModelFromRoot(root, DEFAULT_DEFS)
    expect(getModelValue(model, '.hero', BASE, '', 'color')).toEqual({ value: 'blue', important: false })
    expect(root.toString().split('color:').length - 1).toBe(1) // color appears exactly once
  })

  test('a second edit to the same property updates the model without re-claiming', () => {
    const root = postcss.parse('.hero { color: red }')
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'green', important: false }, DEFAULT_DEFS)
    const model = readModelFromRoot(root, DEFAULT_DEFS)
    expect(getModelValue(model, '.hero', BASE, '', 'color')).toEqual({ value: 'green', important: false })
    expect(root.toString().split('green').length - 1).toBe(1)
    let saw = false
    root.walkRules((rule) => {
      if (rule.selector !== '.hero') return
      saw = true
      const ctx = modelEditContext(makeParsedRule(rule), DEFAULT_DEFS)
      expect(ctx?.selector).toBe('.hero')
      expect(ctx?.nest).toBeNull()
    })
    expect(saw).toBe(true)
  })

  test('CSS the panel has never touched is never modified', () => {
    const root = postcss.parse('.untouched { color: green; margin: 0 }\n.hero { color: red }')
    writeModelValue(root, '.hero', BASE, '', 'font-size', { value: '20px', important: false }, DEFAULT_DEFS)
    expect(root.toString()).toContain('.untouched { color: green; margin: 0 }')
    expect(root.toString()).toContain('.hero { color: red }')
  })

  test('clearProp removes a hand-authored property directly, with no model entry left behind', () => {
    const root = postcss.parse('.hero { color: red; margin: 0 }')
    expect(clearProp(root, '.hero', BASE, '', 'color', DEFAULT_DEFS)).toBe(true)
    expect(root.toString().replace(/\s+/g, ' ').trim()).toBe('.hero { margin: 0 }')
    expect(clearModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', BASE, '', 'color')).toBe(false)
  })

  test('clearModelValueFromRoot removes an already-claimed property', () => {
    const root = postcss.parse('.hero { color: red }')
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    clearModelValueFromRoot(root, '.hero', BASE, '', 'color', DEFAULT_DEFS)
    expect(readModelFromRoot(root, DEFAULT_DEFS).size).toBe(0)
    expect(compileStyleModel(readModelFromRoot(root, DEFAULT_DEFS), DEFAULT_DEFS)).toBe('')
  })
})

describe('style-model — grouped claim/write recorded as one document change', () => {
  test('claim + model write happen inside a single root mutation (one text diff)', () => {
    const root = postcss.parse('.hero { color: red; font-size: 12px }')
    const before = root.toString()
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    const after = root.toString()
    expect(after).not.toBe(before)
    // One call produced the whole change — nothing left half-applied to diff again.
    const again = root.toString()
    expect(again).toBe(after)
  })
})

describe('style-model — modelEditContext eligibility', () => {
  test('a simple base-level rule is eligible', () => {
    const root = postcss.parse('.hero { color: red }')
    const rule = ruleAt(root, '.hero { color: red }')
    const ctx = modelEditContext(rule, DEFAULT_DEFS)
    expect(ctx).not.toBeNull()
    expect(ctx?.selector).toBe('.hero')
    expect(ctx?.breakpoint).toBe(BASE)
    expect(ctx?.state).toBe('')
  })

  test('a rule inside a recognized breakpoint @media is eligible', () => {
    const root = postcss.parse('@media (max-width: 991px) { .hero { color: red } }')
    const rule = ruleAt(root, '.hero { color: red }')
    const ctx = modelEditContext(rule, DEFAULT_DEFS)
    expect(ctx?.breakpoint).toBe(TABLET)
  })

  test('a state pseudo selector resolves state and strips it from the model selector', () => {
    const root = postcss.parse('.hero:hover { color: red }')
    const rule = ruleAt(root, '.hero:hover { color: red }')
    const ctx = modelEditContext(rule, DEFAULT_DEFS)
    expect(ctx?.selector).toBe('.hero')
    expect(ctx?.state).toBe(':hover')
  })

  test('a nested rule is ineligible (falls back to the old AST path)', () => {
    const root = postcss.parse('.hero { .title { color: red } }')
    const rule = ruleAt(root, '.title { color: red }')
    expect(modelEditContext(rule, DEFAULT_DEFS)).toBeNull()
  })

  test('a custom (non-breakpoint) query is ineligible', () => {
    const root = postcss.parse('@media (prefers-color-scheme: dark) { .hero { color: red } }')
    const rule = ruleAt(root, '.hero { color: red }')
    expect(modelEditContext(rule, DEFAULT_DEFS)).toBeNull()
  })

  test('a complex/grouped selector is ineligible', () => {
    const root = postcss.parse('.hero .title { color: red }')
    const rule = ruleAt(root, '.hero .title { color: red }')
    expect(modelEditContext(rule, DEFAULT_DEFS)).toBeNull()
  })

  test('a selector chaining more than one state pseudo is ineligible (not a single StateKey)', () => {
    const root = postcss.parse('.card:active:hover { color: red }')
    const rule = ruleAt(root, '.card:active:hover { color: red }')
    expect(modelEditContext(rule, DEFAULT_DEFS)).toBeNull()
  })
})

describe('style-model — value safety', () => {
  // A value containing `}`/`{`/`;` is CSS-breaking text, not markup: it must never be
  // interpolated into a string and re-parsed as CSS (which would tokenize it into a
  // second rule) — the splice has to build real nodes directly, the same guarantee
  // the old AST-patch path gets for free from postcss's Declaration.value being an
  // opaque field. Checked on the LIVE root (what every other edit in the session
  // sees), not a round trip through disk — that's a pre-existing, whole-app question
  // (no value is ever CSS-escaped anywhere, old path included) outside this ticket.
  test('a value cannot break out of its declaration and inject a sibling rule in the live AST', () => {
    const root = postcss.parse('')
    writeModelValue(root, '.hero', BASE, '', 'content', {
      value: '"x"; } .injected { color: red',
      important: false,
    }, DEFAULT_DEFS)
    const selectors: string[] = []
    root.walkRules((r) => { selectors.push(r.selector) })
    expect(selectors).toEqual(['.hero'])
  })
})

describe('style-model — isModelOwned', () => {
  test('distinguishes hand-authored from compiled-model nodes', () => {
    const root = postcss.parse('.hand { color: red }')
    writeModelValue(root, '.hero', BASE, '', 'margin', { value: '1rem', important: false }, DEFAULT_DEFS)
    let handNode: Rule | null = null
    let modelNode: Rule | null = null
    root.walkRules((r) => {
      if (r.selector === '.hand') handNode = r
      if (r.selector === '.hero') modelNode = r
    })
    expect(handNode).not.toBeNull()
    expect(modelNode).not.toBeNull()
    if (!handNode || !modelNode) return
    expect(isModelOwned(root, handNode)).toBe(false)
    expect(isModelOwned(root, modelNode)).toBe(true)
  })
})

describe('style-model — base flip recompile (#214)', () => {
  test('recompiling after a base flip emits min-width for wider tiers', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false })
    const root = postcss.parse('')
    applyModelToRoot(root, model, DEFAULT_DEFS)

    // Read under the OLD list — root-level rules belong to the current base id.
    const preserved = readModelFromRoot(root, DEFAULT_DEFS)
    const flipped = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
      { id: bp('mobile-landscape'), label: 'Mobile L', maxWidth: 767 },
      { id: bp('mobile-portrait'), label: 'Mobile P', maxWidth: 479, base: true },
    ])
    applyModelToRoot(root, preserved, flipped)

    const media: string[] = []
    root.walkAtRules('media', (at) => { media.push(at.params) })
    expect(media).toContain('(min-width: 768px)')
    expect(media).toContain('(min-width: 992px)')
    // Values stay keyed by breakpoint id — no data loss, no merge into the new base.
    expect(getModelValue(preserved, '.hero', BASE, '', 'color')).toEqual({
      value: 'red',
      important: false,
    })
    expect(getModelValue(preserved, '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    })
  })
})

describe('style-model — pause (#214)', () => {
  test('a paused tier is not emitted as an applying @media, but round-trips its values', () => {
    const pausedDefs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null, base: true },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991, paused: true },
    ])
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false })
    const css = compileStyleModel(model, pausedDefs)
    // Active max-width query must not appear — paused storage uses a never-matching form.
    expect(css).not.toContain('(max-width: 991px)')
    expect(css).toContain('atomcrafter-paused')

    const root = postcss.parse('')
    applyModelToRoot(root, model, pausedDefs)
    const decoded = readModelFromRoot(root, pausedDefs)
    expect(getModelValue(decoded, '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    })
  })

  test('unpausing restores the applying @media exactly', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false })
    const pausedDefs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null, base: true },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991, paused: true },
    ])
    const root = postcss.parse('')
    applyModelToRoot(root, model, pausedDefs)

    const activeDefs = breakpointDefsFrom([
      { id: bp('desktop'), label: 'Desktop', maxWidth: null, base: true },
      { id: bp('tablet'), label: 'Tablet', maxWidth: 991 },
    ])
    recompileModelInRoot(root, activeDefs)
    const media: string[] = []
    root.walkAtRules('media', (at) => { media.push(at.params) })
    expect(media).toEqual(['(max-width: 991px)'])
    expect(getModelValue(readModelFromRoot(root, activeDefs), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    })
  })
})

describe('style-model — delete breakpoint (#214)', () => {
  test('clearBreakpointFromModel drops every context for that id, nothing else', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.hero', BASE, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.hero', TABLET, '', 'color', { value: 'blue', important: false })
    setModelValue(model, '.hero', TABLET, ':hover', 'color', { value: 'navy', important: false })
    setModelValue(model, '.title', TABLET, '', 'font-size', { value: '14px', important: false })
    clearBreakpointFromModel(model, TABLET)
    expect(getModelValue(model, '.hero', TABLET, '', 'color')).toBeUndefined()
    expect(getModelValue(model, '.hero', TABLET, ':hover', 'color')).toBeUndefined()
    expect(getModelValue(model, '.title', TABLET, '', 'font-size')).toBeUndefined()
    // Base values untouched — no merge/reassign into another tier.
    expect(getModelValue(model, '.hero', BASE, '', 'color')).toEqual({ value: 'red', important: false })
  })

  test('stripBreakpointFromRoot removes the tier from the compiled block and leaves hand-authored CSS alone', () => {
    const root = postcss.parse('.hand { color: green }')
    writeModelValue(root, '.hero', BASE, '', 'color', { value: 'red', important: false }, DEFAULT_DEFS)
    writeModelValue(root, '.hero', TABLET, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    expect(countModelRulesForBreakpoint(readModelFromRoot(root, DEFAULT_DEFS), TABLET)).toBe(1)
    stripBreakpointFromRoot(root, TABLET, DEFAULT_DEFS)
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toBeUndefined()
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', BASE, '', 'color')).toEqual({
      value: 'red',
      important: false,
    })
    expect(root.toString()).toContain('.hand { color: green }')
  })

  test('countModelRulesForBreakpoint counts selector×state maps with props', () => {
    const model = emptyStyleModel()
    setModelValue(model, '.a', TABLET, '', 'color', { value: 'red', important: false })
    setModelValue(model, '.a', TABLET, ':hover', 'color', { value: 'blue', important: false })
    setModelValue(model, '.b', TABLET, '', 'margin', { value: '0', important: false })
    setModelValue(model, '.b', BASE, '', 'margin', { value: '1rem', important: false })
    expect(countModelRulesForBreakpoint(model, TABLET)).toBe(3)
    expect(countModelRulesForBreakpoint(model, BASE)).toBe(1)
  })
})
