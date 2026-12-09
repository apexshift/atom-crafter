// consumer: style-panel property-row magenta responsive indicator (#801).
import { useStyleStore } from '../useStyleStore'

/** Magenta “differs at another breakpoint” cue — same token as canvas dots. */
export function ResponsivePropDot({ props }: { props: readonly string[] }) {
  const differing = useStyleStore((s) => s.differingProperties)
  const show = props.some((name) => differing.includes(name))
  if (!show) return null
  return (
    <span
      className="section-block-dot is-responsive"
      role="img"
      title="Differs at another breakpoint"
      aria-label="Differs at another breakpoint"
    />
  )
}
