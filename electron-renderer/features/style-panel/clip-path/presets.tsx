// consumer: ClipPath view — preset Select options and icons.
import type { SelectOption } from '../../../primitives/ui/Select'
import {
  type ClipShape,
  CORNERS,
  DEFAULT_SHAPE_PATH_DATA,
  PRESET_NAMES,
  PRESETS,
} from './css'

export function PresetIcon({ shape }: { shape: ClipShape }) {
  if (shape.kind === 'none') {
    return (
      <svg
        className="clip-path_preset-icon"
        viewBox="-8 -8 116 116"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        <line x1="22" y1="78" x2="78" y2="22" />
      </svg>
    )
  }

  const insetIconRadius = shape.kind === 'inset'
    ? Math.max(36, ...CORNERS.flatMap((corner) => [shape.radii[corner].x, shape.radii[corner].y]))
    : 0

  return (
    <svg
      className="clip-path_preset-icon"
      viewBox="-8 -8 116 116"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {shape.kind === 'polygon' ? (
        <polygon points={shape.points.map((p) => `${p.x},${p.y}`).join(' ')} />
      ) : null}
      {shape.kind === 'circle' ? <circle cx={shape.cx} cy={shape.cy} r={shape.radius} /> : null}
      {shape.kind === 'ellipse' ? <ellipse cx={shape.cx} cy={shape.cy} rx={shape.rx} ry={shape.ry} /> : null}
      {shape.kind === 'inset' ? <rect x="0" y="0" width="100" height="100" rx={insetIconRadius} ry={insetIconRadius} /> : null}
      {shape.kind === 'shape' ? <path d={shape.pathData || DEFAULT_SHAPE_PATH_DATA} fillRule={shape.fillRule} /> : null}
      {shape.kind === 'raw' ? <path d="M16 70C16 42 34 24 56 28C82 32 84 56 62 58C44 60 42 80 62 84C78 88 92 78 92 58" /> : null}
    </svg>
  )
}


export const PRESET_OPTIONS: SelectOption<string>[] = PRESET_NAMES.map((name) => ({
  value: name,
  label: name,
  icon: <PresetIcon shape={PRESETS[name]} />,
}))

