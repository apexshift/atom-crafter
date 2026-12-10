import type { ReactNode } from 'react'
import Tooltip from '../../../primitives/ui/Tooltip'
import type { Contributor } from '../lib/resolved'
import { ResponsivePropDot } from './ResponsivePropDot'

// The style panel's labels are friendly names ("Align", "Gap", "Y") for CSS
// properties. Hovering one for a beat shows which property (or properties) it
// writes — in every state, blue / orange / unset — so the mapping is discoverable
// without clicking. Shown by the shared Tooltip.

/**
 * The tooltip body: the CSS property names, and a note only where one says
 * something about the control itself (an orange label opens a popover, and has
 * to say so).
 *
 * It used to carry what the page computed for each property underneath — "on
 * the page: 16px (<div>)". That is the value the control already shows, said
 * again in smaller type, and it turned a two-word answer into a paragraph. The
 * question a label's tooltip answers is which property this is.
 */
export function PropertyLabelTip({ props, note }: { props: readonly string[]; note?: ReactNode }) {
  return (
    <>
      <span className="u-prop-tip">{props.join(', ')}</span>
      {note ? <div className="u-prop-tip-note">{note}</div> : null}
    </>
  )
}

/** Orange-label tip: inherited-from-wider vs set-through-another-selector (#800). */
export function orangeProvenanceNote(
  contributors?: readonly Contributor[],
  /** Optional other-selector detail (e.g. `Set by .foo — click to see all selectors`). */
  otherDetail?: string,
): string {
  const shown = contributors?.find((c) => c.winning) ?? contributors?.[0]
  if (shown?.inherited) {
    const from = shown.inheritedFrom?.trim() || 'a wider breakpoint'
    return `Inherited from ${from} — click to see all`
  }
  return otherDetail ?? 'Set through another selector — click to see all'
}

/**
 * The orange label state: the property is set, but through a selector other than
 * the picked one — the button opens the provenance popover. Shared by every section
 * (Size, Typography, Borders, Background, Effects, Position, …) so they all get the
 * same hover tooltip naming the property.
 */
export function ProvenanceLabel({ label, props, className = 'embed-editor_size-label', busy, anchorProp, onProvenance, contributors, note }: {
  label: ReactNode
  /** Properties this label covers — shown in the tooltip. */
  props: readonly string[]
  className?: string
  busy: boolean
  /** The property whose provenance the click opens (defaults to the first). */
  anchorProp?: string
  onProvenance: (prop: string, anchor: DOMRect) => void
  /** Cascade contributors — used to pick inherited vs other-selector orange copy. */
  contributors?: readonly Contributor[]
  /** Override the auto note from `contributors`. */
  note?: ReactNode
}) {
  const tipNote = note ?? orangeProvenanceNote(contributors)
  return (
    <Tooltip content={<PropertyLabelTip props={props} note={tipNote} />} side="top" align="center">
      <button
        type="button"
        className={`${className} embed-editor_prop-orange`}
        disabled={busy}
        onClick={(event) => onProvenance(anchorProp ?? props[0], event.currentTarget.getBoundingClientRect())}
      >
        {label}
        <ResponsivePropDot props={props} />
      </button>
    </Tooltip>
  )
}
