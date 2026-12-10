import SegmentedControl, { type SegmentedFieldOption } from '../../primitives/ui/SegmentedControl'
import { useHighlight } from './lib/computed-style'
import { FlexRowIcon, FlexColumnIcon, FlexRowReverseIcon, FlexColumnReverseIcon } from '../../primitives/icons/index.ts'

// The value editor for `flex-direction`. Shows Row / Column / Row reverse / Column
// reverse as segments; anything else (var(--x), inherit, …) falls through to the
// text input via the field variant's Custom escape hatch.

const OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: 'row',            label: <FlexRowIcon />,           ariaLabel: 'Row',            menuLabel: 'Row'            },
  { value: 'column',         label: <FlexColumnIcon />,        ariaLabel: 'Column',         menuLabel: 'Column'         },
  { value: 'row-reverse',    label: <FlexRowReverseIcon />,    ariaLabel: 'Row reverse',    menuLabel: 'Row reverse'    },
  { value: 'column-reverse', label: <FlexColumnReverseIcon />, ariaLabel: 'Column reverse', menuLabel: 'Column reverse' },
]

export default function DirectionControl({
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
  const resolvedValue = useHighlight(value.trim().toLowerCase(), 'flex-direction', OPTIONS.map((option) => option.value), 'row')
  return (
    <SegmentedControl
      variant="field"
      options={OPTIONS}
      value={value}
      resolvedValue={resolvedValue}
      important={important}
      prop="flex-direction"
      fallback="row"
      busy={busy}
      ariaLabel="Direction"
      onCommit={onCommit}
    />
  )
}
