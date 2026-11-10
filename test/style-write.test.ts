// Style-write façade (#794): routing for create/commit and model-first first override.

import postcss from 'postcss'
import { describe, expect, test } from 'vitest'
import { routeCreateWrite, routeCommitWrite } from '../src/style-panel/lib/style-write'
import {
  getModelValue,
  readModelFromRoot,
  writeModelValue,
} from '../src/style-panel/lib/style-model'
import { breakpointDefsFrom } from '../src/style-panel/lib/native-styles'
import { DEFAULT_BREAKPOINTS } from '../shared/breakpoints.ts'
import { bp } from './helpers/breakpoints'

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
})
