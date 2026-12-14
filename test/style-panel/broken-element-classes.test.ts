import postcss, { type Rule } from 'postcss'
import { describe, expect, test } from 'vitest'
import { moveBrokenElementRules, sharedStyleTarget } from '../../electron-renderer/features/style-panel/lib/broken-element-classes'
import type { StyleDoc } from '../../electron-renderer/features/style-panel/lib/embed-sources'
import { CSS_LAYER_ORDER_LINE } from '../../shared/cssLayers'

const SHEET = [
  '.ace-k3f9q28b {',
  '  color: blue;',
  '}',
  '',
  '.ace-8oo2erj2 {',
  '  color: red;',
  '',
  '  &:focus-within {',
  '    outline: 1px solid;',
  '  }',
  '}',
  '',
  '.ace-8oo2erj2:hover {',
  '  color: green;',
  '}',
  '',
  '@media (min-width: 40rem) {',
  '  .ace-8oo2erj2 {',
  '    padding: 1rem;',
  '  }',
  '}',
  '',
].join('\n')

const LAYERED = [
  CSS_LAYER_ORDER_LINE,
  '',
  '@layer ac.shared {',
  '  .card {',
  '    color: black;',
  '  }',
  '}',
  '',
].join('\n')

function ruleNamed(root: postcss.Root, selector: string): Rule {
  let found: Rule | null = null
  root.walkRules((rule) => { if (!found && rule.selector === selector) found = rule })
  if (!found) throw new Error(`no ${selector} rule`)
  return found
}

describe('moveBrokenElementRules', () => {
  test('moves a hand-broken class, its states, nesting and breakpoints into ac.shared', () => {
    const sheet = postcss.parse(SHEET)
    const target = postcss.parse(LAYERED)
    expect(moveBrokenElementRules(sheet, target)).toEqual(['ace-8oo2erj2'])
    expect(sheet.toString()).toBe('.ace-k3f9q28b {\n  color: blue;\n}\n')
    expect(target.toString()).toBe([
      CSS_LAYER_ORDER_LINE,
      '',
      '@layer ac.shared {',
      '  .card {',
      '    color: black;',
      '  }',
      '',
      '  .ace-8oo2erj2 {',
      '    color: red;',
      '',
      '    &:focus-within {',
      '      outline: 1px solid;',
      '    }',
      '  }',
      '',
      '  .ace-8oo2erj2:hover {',
      '    color: green;',
      '  }',
      '',
      '  @media (min-width: 40rem) {',
      '    .ace-8oo2erj2 {',
      '      padding: 1rem;',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'))
  })

  test('a breakpoint rule joins the matching query already in ac.shared', () => {
    const sheet = postcss.parse('@media (min-width:40rem) {\n  .hero {\n    padding: 1rem;\n  }\n}\n')
    const target = postcss.parse([
      CSS_LAYER_ORDER_LINE,
      '',
      '@layer ac.shared {',
      '  @media (min-width: 40rem) {',
      '    .card {',
      '      color: black;',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'))
    expect(moveBrokenElementRules(sheet, target)).toEqual(['hero'])
    expect(sheet.toString().trim()).toBe('')
    expect(target.toString()).toBe([
      CSS_LAYER_ORDER_LINE,
      '',
      '@layer ac.shared {',
      '  @media (min-width: 40rem) {',
      '    .card {',
      '      color: black;',
      '    }',
      '    .hero {',
      '      padding: 1rem;',
      '    }',
      '  }',
      '}',
      '',
    ].join('\n'))
  })

  test('an unlayered stylesheet takes the rules unlayered', () => {
    const sheet = postcss.parse('.hero {\n  color: red;\n}\n')
    const target = postcss.parse('.card {\n  color: black;\n}\n')
    expect(moveBrokenElementRules(sheet, target)).toEqual(['hero'])
    expect(target.toString()).toBe('.card {\n  color: black;\n}\n.hero {\n  color: red;\n}\n')
    expect(target.toString()).not.toContain('@layer')
  })

  test('a layered stylesheet without an ac.shared block gets one', () => {
    const sheet = postcss.parse('.hero {\n  color: red;\n}\n')
    const target = postcss.parse(`${CSS_LAYER_ORDER_LINE}\n`)
    moveBrokenElementRules(sheet, target)
    expect(target.toString()).toBe(`${CSS_LAYER_ORDER_LINE}\n@layer ac.shared {\n  .hero {\n    color: red;\n  }\n}\n`)
  })

  test('a model block the move empties leaves no markers behind', () => {
    const sheet = postcss.parse('.ace-k3f9q28b {\n  color: blue;\n}\n\n/* atomcrafter:model */\n\n.hero {\n  color: red;\n}\n\n/* /atomcrafter:model */\n')
    moveBrokenElementRules(sheet, postcss.parse(LAYERED))
    expect(sheet.toString()).toBe('.ace-k3f9q28b {\n  color: blue;\n}\n')
  })

  test('element-class rules and mixed selector lists stay in the sheet', () => {
    const css = '.ace-k3f9q28b, .hero {\n  color: red;\n}\n\n.ace-47uk7i4f:hover {\n  color: blue;\n}\n\nh1 {\n  color: green;\n}\n'
    const sheet = postcss.parse(css)
    const target = postcss.parse(LAYERED)
    expect(moveBrokenElementRules(sheet, target)).toEqual([])
    expect(sheet.toString()).toBe(css)
    expect(target.toString()).toBe(LAYERED)
  })

  test('each moved name is listed once, in source order', () => {
    const sheet = postcss.parse('.b {\n  color: red;\n}\n.a, .b:hover {\n  color: blue;\n}\n.b:focus {\n  color: green;\n}\n')
    expect(moveBrokenElementRules(sheet, postcss.parse(LAYERED))).toEqual(['b', 'a'])
  })

  test('the moved rule is the same node, so a held reference still edits it', () => {
    const sheet = postcss.parse(SHEET)
    const target = postcss.parse(LAYERED)
    const held = ruleNamed(sheet, '.ace-8oo2erj2:hover')
    moveBrokenElementRules(sheet, target)
    held.append({ prop: 'background', value: 'white' })
    expect(held.root()).toBe(target)
    expect(target.toString()).toContain('.ace-8oo2erj2:hover {\n    color: green;\n    background: white;\n  }')
  })
})

function fileDoc(path: string, css: string, order: number): StyleDoc {
  return {
    source: { key: `file:${path}`, label: path, classNames: [], fromComponent: false, componentName: null, order, element: path, origin: { kind: 'file', path } },
    code: css,
    segments: ['', ''],
    regions: [{ start: 0, end: css.length, css, root: postcss.parse(css) }],
  }
}

describe('sharedStyleTarget', () => {
  const sheet = fileDoc('/p/src/styles/elements.css', '', 0)
  const plain = fileDoc('/p/src/styles/main.css', '', 1)
  const layered = fileDoc('/p/src/styles/site.css', LAYERED, 2)

  test('prefers a layered project stylesheet and never picks the element stylesheet', () => {
    expect(sharedStyleTarget([sheet, plain, layered], '/p', null)).toBe(layered)
  })

  test('with no layered stylesheet it takes the picked one, else the first', () => {
    const other = fileDoc('/p/src/styles/other.css', '', 3)
    expect(sharedStyleTarget([sheet, plain, other], '/p', other.source.key)).toBe(other)
    expect(sharedStyleTarget([sheet, plain, other], '/p', null)).toBe(plain)
  })

  test('is null when the element stylesheet is the only one', () => {
    expect(sharedStyleTarget([sheet], '/p', null)).toBeNull()
  })
})
