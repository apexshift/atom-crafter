// consumer: SpacingBox side drag — seed startNum/unit when the authored side
// is a var() (or other non-numeric) so the drag does not start at 0 (#777).

export type DragSeed = { num: number; unit: string }

export type DragSeedOpts = {
  /** Declared value of the variable the side binds to, when known (e.g. `0.5rem`). */
  variableValue?: string | null
  /** Canvas/computed size of the side in CSS px. */
  measuredPx?: number | null
}

/** How many CSS px one unit spans — same map as SpacingBox drag sensitivity. */
export function pxPerUnit(unit: string): number {
  switch (unit) {
    case 'px': return 1
    case 'rem':
    case 'em': return 16
    case 'pt': return 96 / 72
    default: return 16
  }
}

function fromLength(raw: string): DragSeed | null {
  const stripped = raw.trim().replace(/\s*!important\s*$/i, '').trim()
  const match = stripped.match(/^(-?\d*\.?\d+)\s*([a-z%]*)$/i)
  if (!match) return null
  return { num: parseFloat(match[1]), unit: match[2].toLowerCase() || 'rem' }
}

function fromMeasuredPx(px: number, preferredUnit = 'rem'): DragSeed {
  const per = pxPerUnit(preferredUnit)
  const num = Math.round((px / per) * 100) / 100
  return { num, unit: preferredUnit }
}

/**
 * Where a spacing-side drag should start.
 *
 * Plain lengths keep their number+unit. `var(...)` sides prefer the variable's
 * resolved length; otherwise measured px converted to rem (default). Last resort
 * is `{ num: 0, unit: 'rem' }` so the drag still has a unit.
 */
export function dragSeedFromSide(authored: string, opts: DragSeedOpts = {}): DragSeed {
  const plain = fromLength(authored)
  if (plain) return plain

  if (opts.variableValue) {
    const fromVar = fromLength(opts.variableValue)
    if (fromVar) return fromVar
  }

  if (opts.measuredPx != null && Number.isFinite(opts.measuredPx)) {
    return fromMeasuredPx(opts.measuredPx)
  }

  return { num: 0, unit: 'rem' }
}
