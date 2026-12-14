import type { Root } from 'postcss'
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
import { writeModelValue } from '../../electron-renderer/features/style-panel/lib/style-model'
import { breakpointDefsFrom, mediaParamsForBreakpoint } from '../../electron-renderer/features/style-panel/lib/native-styles'
import type { StyleRegion } from '../../electron-renderer/features/style-panel/lib/types'
import { CSS_LAYER_ORDER_LINE } from '../../shared/cssLayers'
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts'
import { bp } from '../helpers/breakpoints'

const DEFS = breakpointDefsFrom(DEFAULT_BREAKPOINTS)
const red = { value: 'red', important: false }
const HAND = '.hand {\n  color: blue;\n}\n'

function regionOf(css: string): StyleRegion & { root: Root } {
  const region: StyleRegion = { start: 0, end: css.length, css, root: null }
  const root = parseRegion(region)
  if (!root) throw new Error(`unparseable fixture: ${css}`)
  return { ...region, root }
}

function writeEverything(css: string): string {
  const region = regionOf(css)
  createRuleAtRoot(region, '.card .title', 'color', 'red', false)
  writeModelValue(region.root, '.card', bp('desktop'), '', 'color', red, DEFS)
  writeModelValue(region.root, '.card', bp('tablet'), '', 'color', red, DEFS)
  createRuleInMedia(region, mediaParamsForBreakpoint(bp('mobile-portrait'), DEFS) ?? '', '.card .title', 'color', 'red', false)
  createRuleInQuery(region, '@container (width < 40em)', '.card .title', 'color', 'red', false)
  ensureQueryBlock(region, '@supports (display: grid)')
  createNestedRule(region, [{ kind: 'selector', selector: '.hero' }, { kind: 'selector', selector: '.lede' }], 'color', 'red', false)
  ensureNestPath(region, [{ kind: 'selector', selector: '.band' }, { kind: 'atrule', name: 'container', params: '(width < 30em)' }])
  return region.root.toString()
}

function indented(css: string, unit: string): string {
  return css.split('\n').map((line) => line ? `${unit}${line}` : line).join('\n')
}

const STATEMENTS = [
  ['@import', '@import url("x.css");'],
  ['@charset', '@charset "utf-8";'],
]

describe.each([
  ['a hand-written rule', HAND, '  '],
  ['nothing', '', '    '],
])('new rules after a leading statement followed by %s', (_rest, rest, unit) => {
  const plain = writeEverything(rest).trim()
  const written = plain.slice(rest.length).trim()

  test('the writes into the sheet without the statement open every block with " {"', () => {
    expect(plain).toContain('.card .title {\n')
    expect(plain).not.toMatch(/\S\{/)
  })

  test.each(STATEMENTS)('after %s they read the same as in the sheet without it', (_name, statement) => {
    expect(writeEverything(`${statement}\n${rest}`).trim()).toBe(`${statement}\n${plain}`)
  })

  test('after the layer order line they read the same, one level in, inside @layer ac.shared', () => {
    expect(writeEverything(`${CSS_LAYER_ORDER_LINE}\n${rest}`).trim()).toBe(
      `${CSS_LAYER_ORDER_LINE}\n@layer ac.shared {\n${indented(written, unit)}\n}\n${rest}`.trim(),
    )
  })
})
