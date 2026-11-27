// A nested selector's identity is its nest path. The flat selector that
// combining `&` produces (`.parent:hover`) is a different selector.

/** One step of a typed nesting path: a selector level or a query (at-rule) level. */
export type NestStep =
  | { kind: 'selector'; selector: string }
  | { kind: 'atrule'; name: string; params: string }

export function nestPathsEqual(a: NestStep[] | undefined, b: NestStep[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  return a.every((step, i) => {
    const other = b[i]
    if (!other || step.kind !== other.kind) return false
    if (step.kind === 'selector' && other.kind === 'selector') return step.selector === other.selector
    if (step.kind === 'atrule' && other.kind === 'atrule') return step.name === other.name && step.params === other.params
    return false
  })
}

/** Chip key for a nest path. It does not collide with selectorKey of the flat form. */
export function nestKey(path: NestStep[]): string {
  return `nest:${path.map((step) => (
    step.kind === 'selector' ? `s:${step.selector}` : `a:${step.name}:${step.params}`
  )).join('/')}`
}

/** The source the chip shows, e.g. `.parent { &:hover }`. */
export function formatNestSource(path: NestStep[]): string {
  const label = (step: NestStep) => (
    step.kind === 'selector' ? step.selector : `@${step.name} ${step.params}`.trim()
  )
  let out = ''
  for (let i = path.length - 1; i >= 0; i -= 1) {
    const part = label(path[i])
    out = out ? `${part} { ${out} }` : part
  }
  return out
}
