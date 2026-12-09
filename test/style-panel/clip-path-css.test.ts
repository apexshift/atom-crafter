// Clip-path CSS in / CSS out. The parse/format module is pure, so these tests
// never mount the ClipPath view: CSS (or pasted SVG) → shape → CSS must come
// back unchanged, and obvious twins must parse to equal shapes.

import {
  formatClipPath,
  normalizeClipPathValue,
  parseClipPath,
  parseClipPathInput,
  parseSvgClipPathPolygon,
  parseSvgClipPathShape,
  shapesEqual,
  type ClipShape,
} from '../../electron-renderer/features/style-panel/clip-path/css'

function parsed(css: string): ClipShape {
  const shape = parseClipPath(css)
  if (!shape) throw new Error(`did not parse: ${css}`)
  return shape
}

function roundtrip(css: string) {
  return formatClipPath(parsed(css))
}

describe('clip-path css — roundtrip', () => {
  it.each([
    ['none', 'none'],
    ['polygon', 'polygon(0% 0%, 100% 0%, 50% 100%)'],
    ['polygon with decimals', 'polygon(12.5% 0%, 100% 33.3%, 87.5% 100%, 0% 66.7%)'],
    ['circle', 'circle(42% at 50% 50%)'],
    ['circle off-centre', 'circle(25.5% at 30% 70%)'],
    ['ellipse', 'ellipse(44% 30% at 50% 50%)'],
    ['inset, one value', 'inset(12%)'],
    ['inset, two values', 'inset(10% 20%)'],
    ['inset, three values', 'inset(10% 20% 30%)'],
    ['inset, four values', 'inset(10% 20% 30% 40%)'],
    ['inset, rounded', 'inset(12% round 24%)'],
    ['inset, per-corner radii', 'inset(5% round 1% 2% 3% 4%)'],
    ['inset, elliptical radii', 'inset(5% round 10% / 20%)'],
    ['shape()', 'shape(from 0% 0%, line to 100% 0%, line to 50% 100%, close)'],
    ['shape() evenodd', 'shape(evenodd from 0% 0%, line to 100% 0%, line to 50% 100%, close)'],
  ])('%s: %s', (_label, css) => {
    expect(roundtrip(css)).toBe(css)
  })

  it('parses each kind to the shape it names', () => {
    expect(parsed('none')).toEqual({ kind: 'none' })
    expect(parsed('polygon(0% 0%, 100% 0%, 50% 100%)')).toEqual({
      kind: 'polygon',
      points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }],
    })
    expect(parsed('circle(42% at 30% 70%)')).toEqual({ kind: 'circle', radius: 42, cx: 30, cy: 70 })
    expect(parsed('ellipse(44% 30% at 50% 60%)')).toEqual({ kind: 'ellipse', rx: 44, ry: 30, cx: 50, cy: 60 })
    expect(parsed('inset(10% 20% 30% 40%)')).toMatchObject({ kind: 'inset', top: 10, right: 20, bottom: 30, left: 40 })
  })

  it('rounds to one decimal place on the way out', () => {
    expect(roundtrip('circle(33.333% at 50% 50%)')).toBe('circle(33.3% at 50% 50%)')
  })

  it('reads a pasted clip-path declaration, prefixed or not', () => {
    expect(formatClipPath(parseClipPathInput('clip-path: circle(42% at 50% 50%);')!)).toBe('circle(42% at 50% 50%)')
    expect(formatClipPath(parseClipPathInput('.x { -webkit-clip-path: inset(12%); }')!)).toBe('inset(12%)')
    expect(parseClipPathInput('   ')).toBeNull()
  })

  it('normalises empty and none to the none shape', () => {
    for (const value of [null, undefined, '', 'none', ' NONE ']) {
      expect(normalizeClipPathValue(value)).toEqual({ shape: { kind: 'none' }, css: 'none' })
    }
    expect(normalizeClipPathValue('ellipse(44% 30% at 50% 50%)').css).toBe('ellipse(44% 30% at 50% 50%)')
  })
})

describe('clip-path css — twins parse to equal shapes', () => {
  it.each([
    ['none casing', 'none', 'NONE'],
    ['circle default centre', 'circle(42%)', 'circle(42% at 50% 50%)'],
    ['unitless zero', 'polygon(0 0, 100% 0, 50% 100%)', 'polygon(0% 0%, 100% 0%, 50% 100%)'],
    ['inset full vs shorthand', 'inset(10% 20% 10% 20%)', 'inset(10% 20%)'],
    ['inset all-equal vs single', 'inset(12% 12% 12% 12%)', 'inset(12%)'],
    ['inset round 0 vs no round', 'inset(12% round 0%)', 'inset(12%)'],
    ['inset radii slash, equal axes', 'inset(5% round 10% / 10%)', 'inset(5% round 10%)'],
  ])('%s', (_label, a, b) => {
    expect(shapesEqual(parsed(a), parsed(b))).toBe(true)
  })

  it('tells different shapes apart', () => {
    expect(shapesEqual(parsed('circle(42%)'), parsed('circle(43%)'))).toBe(false)
    expect(shapesEqual(parsed('inset(10% 20%)'), parsed('inset(20% 10%)'))).toBe(false)
    expect(shapesEqual(parsed('circle(42%)'), parsed('ellipse(42% 42%)'))).toBe(false)
  })
})

describe('clip-path css — SVG → shape → CSS', () => {
  const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`

  it('turns an SVG polygon into a clip-path polygon that roundtrips', () => {
    const shape = parseSvgClipPathPolygon(svg('<polygon points="0,0 100,0 50,100"/>'))
    expect(shape).toEqual({ kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 100 }] })
    const css = formatClipPath(shape!)
    expect(css).toBe('polygon(0% 0%, 100% 0%, 50% 100%)')
    expect(shapesEqual(parsed(css), shape!)).toBe(true)
  })

  it('scales SVG coordinates by the viewBox', () => {
    const shape = parseSvgClipPathPolygon(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 50"><polygon points="0,0 200,0 100,50"/></svg>',
    )
    expect(formatClipPath(shape!)).toBe('polygon(0% 0%, 100% 0%, 50% 100%)')
  })

  it.each([
    ['polygon', '<polygon points="0,0 100,0 50,100"/>'],
    ['rect', '<rect x="10" y="10" width="80" height="80"/>'],
    ['circle', '<circle cx="50" cy="50" r="40"/>'],
    ['path', '<path d="M0 0H100V100H0Z"/>'],
  ])('turns an SVG %s into a shape() that roundtrips through CSS', (_label, body) => {
    const shape = parseSvgClipPathShape(svg(body))
    expect(shape?.kind).toBe('shape')
    const css = formatClipPath(shape!)
    expect(css).toMatch(/^shape\(from /)
    expect(formatClipPath(parsed(css))).toBe(css)
    expect(shapesEqual(parsed(css), { ...shape!, pathData: undefined })).toBe(true)
  })

  it('a triangle path becomes the same shape() as its polygon twin', () => {
    const fromPath = parseSvgClipPathShape(svg('<path d="M0 0L100 0L50 100Z"/>'))
    const fromPolygon = parseSvgClipPathShape(svg('<polygon points="0,0 100,0 50,100"/>'))
    expect(formatClipPath(fromPath!)).toBe(formatClipPath(fromPolygon!))
  })

  it('rejects what it cannot express', () => {
    expect(parseSvgClipPathShape('not svg')).toBeNull()
    expect(parseSvgClipPathShape(svg('<text>hi</text>'))).toBeNull()
    expect(parseSvgClipPathPolygon(svg('<circle cx="50" cy="50" r="40"/>'))).toBeNull()
  })
})
