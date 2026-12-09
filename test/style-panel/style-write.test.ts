// Style-write façade (#794): routing for create/commit and model-first first override.

import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import {
  liveSuppressMessage,
  restoreRegionCss,
  routeCommitWrite,
  routeCreateWrite,
  routeLiveWrite,
  shouldCancelStaleWrite,
  snapshotRegionCss,
} from '../../electron-renderer/features/style-panel/lib/style-write'
import {
  getModelValue,
  readModelFromRoot,
  writeModelValue,
} from '../../electron-renderer/features/style-panel/lib/style-model'
import { breakpointDefsFrom } from '../../electron-renderer/features/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const DEFAULT_DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
const BASE = bp('desktop')
const TABLET = bp('tablet')

describe('routeCreateWrite — model vs AST (#794)', () => {
  test('simple selector at a project breakpoint routes to the model', () => {
    expect(routeCreateWrite({ selector: '.hero', breakpoint: TABLET, typedNested: false })).toEqual({
      path: 'model',
      selector: '.hero',
      breakpoint: TABLET,
      state: '',
    })
  })

  test('strips a single state pseudo for the model key', () => {
    expect(routeCreateWrite({ selector: '.hero:hover', breakpoint: BASE, typedNested: false })).toEqual({
      path: 'model',
      selector: '.hero',
      breakpoint: BASE,
      state: ':hover',
    })
  })

  test('custom query (no project breakpoint) stays on the AST path', () => {
    expect(routeCreateWrite({ selector: '.hero', breakpoint: null, typedNested: false })).toEqual({
      path: 'ast',
      reason: 'custom-query',
    })
  })

  test('typed nested create stays on the AST path', () => {
    expect(routeCreateWrite({ selector: '.hero', breakpoint: TABLET, typedNested: true })).toEqual({
      path: 'ast',
      reason: 'nested',
    })
  })

  test('complex or multi-pseudo selectors stay on the AST path', () => {
    expect(routeCreateWrite({ selector: '.hero .title', breakpoint: TABLET, typedNested: false })).toEqual({
      path: 'ast',
      reason: 'complex-selector',
    })
    expect(routeCreateWrite({ selector: '.card:active:hover', breakpoint: TABLET, typedNested: false })).toEqual({
      path: 'ast',
      reason: 'complex-selector',
    })
  })
})

describe('routeCommitWrite — in-scope ordinary commit (#794)', () => {
  test('eligible existing rule commits through the model', () => {
    expect(routeCommitWrite({ modelEligible: true })).toEqual({ path: 'model' })
  })

  test('ineligible rule falls back to AST', () => {
    expect(routeCommitWrite({ modelEligible: false })).toEqual({ path: 'ast' })
  })
})

describe('routeLiveWrite — ownership + suppress (#795)', () => {
  test('in-scope live matches commit (model path)', () => {
    expect(routeLiveWrite({
      modelEligible: true,
      breakpointMismatch: false,
      groupedSplittable: false,
    })).toEqual({ path: 'model' })
    expect(routeCommitWrite({ modelEligible: true })).toEqual({ path: 'model' })
  })

  test('out-of-scope live matches commit (AST path)', () => {
    expect(routeLiveWrite({
      modelEligible: false,
      breakpointMismatch: false,
      groupedSplittable: false,
    })).toEqual({ path: 'ast' })
  })

  test('breakpoint mismatch and grouped selectors suppress with feedback copy', () => {
    expect(routeLiveWrite({
      modelEligible: true,
      breakpointMismatch: true,
      groupedSplittable: false,
    })).toEqual({ path: 'suppress', reason: 'breakpoint-mismatch' })
    expect(routeLiveWrite({
      modelEligible: true,
      breakpointMismatch: false,
      groupedSplittable: true,
    })).toEqual({ path: 'suppress', reason: 'grouped-selector' })
    expect(liveSuppressMessage('breakpoint-mismatch')).toMatch(/another breakpoint/i)
    expect(liveSuppressMessage('grouped-selector')).toMatch(/grouped/i)
  })
})

describe('shouldCancelStaleWrite — cancel on reselect (#795)', () => {
  test('same selection continues; changed selection cancels', () => {
    const el = { id: 'a' }
    expect(shouldCancelStaleWrite(el, el)).toBe(false)
    expect(shouldCancelStaleWrite(el, { id: 'b' })).toBe(true)
    expect(shouldCancelStaleWrite(el, null)).toBe(true)
  })

  test('snapshot + restore drops an in-memory mutate after cancel', () => {
    const root = postcss.parse('.hero { color: red }')
    const prior = snapshotRegionCss(root)
    root.append(postcss.rule({ selector: '.stale' }))
    expect(root.toString()).toContain('.stale')
    restoreRegionCss(root, prior, postcss.parse)
    expect(root.toString()).toBe('.hero { color: red }')
    expect(root.toString()).not.toContain('.stale')
  })
})

describe('model-first create at a project breakpoint (#794)', () => {
  test('first override at Tablet lands in the compiled model under the correct media', () => {
    const root = postcss.parse('')
    const route = routeCreateWrite({ selector: '.hero', breakpoint: TABLET, typedNested: false })
    expect(route.path).toBe('model')
    if (route.path !== 'model') return

    writeModelValue(root, route.selector, route.breakpoint, route.state, 'color', {
      value: 'blue',
      important: false,
    }, DEFAULT_DEFS)

    const css = root.toString()
    expect(css).toContain('atomcrafter:model')
    expect(css).toContain('(max-width: 991px)')
    expect(css).toContain('color: blue')
    // One @media only — no long-lived hand-authored twin outside the model block.
    expect(css.match(/@media/g)?.length).toBe(1)
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toEqual({
      value: 'blue',
      important: false,
    })
  })

  test('commit updates the model for an in-scope selector', () => {
    const root = postcss.parse('')
    writeModelValue(root, '.hero', TABLET, '', 'color', { value: 'blue', important: false }, DEFAULT_DEFS)
    writeModelValue(root, '.hero', TABLET, '', 'color', { value: 'green', important: false }, DEFAULT_DEFS)
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toEqual({
      value: 'green',
      important: false,
    })
    expect(root.toString()).toContain('color: green')
    expect(root.toString()).not.toContain('color: blue')
  })

  test('live scrub and blur commit share the same model cell (#795)', () => {
    const root = postcss.parse('')
    // Live tick (model-aware) then commit — same ownership as routeLiveWrite/routeCommitWrite.
    writeModelValue(root, '.hero', TABLET, '', 'color', { value: 'olive', important: false }, DEFAULT_DEFS)
    writeModelValue(root, '.hero', TABLET, '', 'color', { value: 'teal', important: false }, DEFAULT_DEFS)
    expect(routeLiveWrite({
      modelEligible: true,
      breakpointMismatch: false,
      groupedSplittable: false,
    }).path).toBe('model')
    expect(getModelValue(readModelFromRoot(root, DEFAULT_DEFS), '.hero', TABLET, '', 'color')).toEqual({
      value: 'teal',
      important: false,
    })
    expect(root.toString().match(/@media/g)?.length).toBe(1)
  })
})
