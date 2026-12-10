import type { ReactNode } from 'react'
import SegmentedControl, { type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
import { useHighlight } from './lib/computed-style'

// The value editor for `display`. Shows Block / Flex / Grid / Inline as segments;
// anything else (var(--x), none, inline-flex, …) falls through to the text input.

const TOOLTIPS: Record<string, ReactNode> = {
  block: <><strong>Block</strong> elements start on a new line and take up the full available width.</>,
  flex: <><strong>Flex</strong> lays out its child elements on a horizontal or vertical axis.</>,
  grid: <><strong>Grid</strong> lets you place items within rows and columns.</>,
  inline: <><strong>Inline</strong> is the default for text content. The text's font size and line height determine its size.</>,
}

const OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'block',  label: 'Block',  menuLabel: 'Block',  tooltip: TOOLTIPS.block  },
  { value: 'flex',   label: 'Flex',   menuLabel: 'Flex',   tooltip: TOOLTIPS.flex   },
  { value: 'grid',   label: 'Grid',   menuLabel: 'Grid',   tooltip: TOOLTIPS.grid   },
  { value: 'inline', label: 'Inline', menuLabel: 'Inline', tooltip: TOOLTIPS.inline },
]

export const DISPLAY_VALUES: readonly string[] = OPTIONS.map(o => o.value)
const DISPLAY_VALUE_SET: ReadonlySet<string> = new Set(DISPLAY_VALUES)

/** True when the display value maps onto the segmented bar (not a free value). */
export function isDisplayValueSupported(value: string): boolean {
  return DISPLAY_VALUE_SET.has(value.trim().toLowerCase())
}

export default function DisplayControl({
  value,
  important,
  busy,
  onCommit,
}: {
  value: string
  important: boolean
  busy: boolean
  onCommit: (value: string, important: boolean) => void
}) {
  const resolvedValue = useHighlight(value.trim().toLowerCase(), 'display', OPTIONS.map((option) => option.value), 'block')
  return (
    <SegmentedControl
      variant="field"
      options={OPTIONS}
      value={value}
      resolvedValue={resolvedValue}
      important={important}
      prop="display"
      fallback="block"
      busy={busy}
      ariaLabel="Display"
      onCommit={onCommit}
    />
  )
}
