import { SpacingFill, useSpacingBox } from './SpacingBox'
import type { ClearProp, LiveSetProp, Read, SelectSelector, SetProp } from './SpacingBox'
import { CenterHorizontallyIcon } from '../icons/index.ts'
import { useStylePanelContext } from './StylePanelContext'
import { StyleSectionRegistry } from './StyleSectionRegistry'

// The Spacing section — the editor's nested margin/padding box. Composes the shared
// SpacingBox primitives: two frames (margin, then padding nested in its centre
// hole) that share one editor popover, each side driven by the resolved model.

type Props = {
  read: Read
  busy: boolean
  setProp: SetProp
  clearProp: ClearProp
  liveSetProp: LiveSetProp
  onProvenance: (prop: string, anchor: DOMRect) => void
  onSelectSelector: SelectSelector
}

// The effective (winning) value of a side, for the centered-state check.
function sideValue(read: Read, prop: string): string {
  const r = read(prop)
  if (!r) return ''
  const src = r.source === 'selected' && r.selectedValue ? r.selectedValue : r.winner
  return src.value.trim().toLowerCase()
}

// "Center horizontally" = margin-left/right auto. Rendered in the Spacing section
// header, next to the collapse arrow. Toggle: set both to auto, or clear both.
export function SpacingCenterButton() {
  const { read, busy, setProp, clearProp } = useStylePanelContext()
  const centered = sideValue(read, 'margin-left') === 'auto' && sideValue(read, 'margin-right') === 'auto'
  const toggle = () => {
    if (centered) { clearProp(['margin-left', 'margin-right']); return }
    setProp('margin-left', 'auto', false)
    setProp('margin-right', 'auto', false)
  }
  return (
    <button
      type="button"
      className={`embed-editor_spacing-center ${centered ? 'is-active' : ''}`}
      disabled={busy}
      title="Center element horizontally. Requires fixed width."
      aria-label="Center horizontally (margin left and right auto)"
      aria-pressed={centered}
      onClick={toggle}
    >
      <CenterHorizontallyIcon />
    </button>
  )
}

export default function SpacingSection() {
  const props: Props = useStylePanelContext()
  const { label, fillHandlers, editor } = useSpacingBox(props, { variableLabels: true })

  return (
    <div className="embed-editor_spacing">
      <div className="embed-editor_spacing-margin">
        <SpacingFill
          frame="margin"
          propFor={(side) => `margin-${side}`}
          read={props.read}
          busy={props.busy}
          setProp={props.setProp}
          liveSetProp={props.liveSetProp}
          {...fillHandlers}
        />
        <span className="embed-editor_spacing-tag">Margin</span>
        {label('margin-top', 'top')}
        {label('margin-right', 'right')}
        {label('margin-bottom', 'bottom')}
        {label('margin-left', 'left')}
        <div className="embed-editor_spacing-padding">
          <SpacingFill
            frame="padding"
            propFor={(side) => `padding-${side}`}
            inward
            read={props.read}
            busy={props.busy}
            setProp={props.setProp}
            liveSetProp={props.liveSetProp}
            {...fillHandlers}
          />
          <span className="embed-editor_spacing-tag">Padding</span>
          {label('padding-top', 'top')}
          {label('padding-right', 'right')}
          {label('padding-bottom', 'bottom')}
          {label('padding-left', 'left')}
          <div className="embed-editor_spacing-content" />
        </div>
      </div>

      {editor}
    </div>
  )
}

StyleSectionRegistry.register({
  id: 'spacing',
  priority: 30,
  component: SpacingSection,
  visibleFor: () => true,
  headerAction: () => <SpacingCenterButton />,
})
