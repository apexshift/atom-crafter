import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Tooltip from '../../ui/Tooltip'
import type { ReactNode } from 'react'

export type SegmentedOption<T extends string> = {
  value: T
  label: ReactNode
  /** Accessible label when `label` is an icon or otherwise not descriptive text. */
  ariaLabel?: string
  /** Rich tooltip shown after a short hover (with a down-arrow to this segment). */
  tooltip?: ReactNode
}

type Props<T extends string> = {
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
  /** Extra class on the container — e.g. to constrain width in a toolbar. */
  className?: string
  /**
   * 'fill' (default) stretches every segment to equal width. 'hug' lets each
   * segment size to its own content and packs them to the start; the sliding
   * indicator then animates to the active segment's actual width.
   */
  widthMode?: 'fill' | 'hug'
  /** Dim and block interaction while still showing the current value — e.g. a
   *  source toggle on a selector that only the embed can style. */
  disabled?: boolean
}

/**
 * Segmented tab control with a sliding indicator (the Clip Path "Scale / Stretch"
 * toggle, extracted for reuse). The indicator is measured from the active button's
 * real geometry, so it lands correctly whether segments are equal-width ('fill')
 * or content-width ('hug'). Fills its container width; constrain via `className`.
 */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  widthMode = 'fill',
  disabled = false,
}: Props<T>) {
  // -1 when nothing matches (an unset control) → the indicator hides.
  const selectedIndex = options.findIndex((option) => option.value === value)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([])
  const [indicator, setIndicator] = useState<{ x: number; width: number } | null>(null)
  const [animated, setAnimated] = useState(false)

  // Measure the active button and park the indicator over it. Re-runs on selection
  // change and observes both the track and the button so it keeps up with layout
  // shifts (container resize, font load, label change).
  useLayoutEffect(() => {
    const root = rootRef.current
    const button = selectedIndex >= 0 ? buttonsRef.current[selectedIndex] : null
    if (!root || !button) { setIndicator(null); return }
    // Use layout offsets (offsetLeft/Width), not getBoundingClientRect: under a CSS
    // `zoom` ancestor, rects come back in scaled coords but the inline px styles below
    // are re-zoomed, which double-scales the indicator. offsets are zoom-independent.
    const measure = () => {
      setIndicator({ x: button.offsetLeft, width: button.offsetWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    observer.observe(button)
    return () => observer.disconnect()
  }, [selectedIndex, options.length, widthMode])

  // Enable the slide transition only after the first placement, so the indicator
  // doesn't fly in from the origin on mount.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAnimated(true))
    return () => window.cancelAnimationFrame(id)
  }, [])

  return (
    <div
      ref={rootRef}
      className={['u-segmented', widthMode === 'hug' ? 'is-hug' : '', disabled ? 'is-disabled' : '', className].filter(Boolean).join(' ')}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
    >
      <span
        className={`u-segmented-indicator${animated ? ' is-animated' : ''}`}
        aria-hidden="true"
        style={
          indicator
            ? { transform: `translateX(${indicator.x}px)`, width: `${indicator.width}px` }
            : { opacity: 0 }
        }
      />
      {options.map((option, index) => (
        <Tooltip key={option.value} content={option.tooltip ?? null} placement="top-center">
          <button
            ref={(el) => { buttonsRef.current[index] = el }}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            aria-label={option.ariaLabel}
            className={`u-segmented-button${option.value === value ? ' is-selected' : ''}`}
            disabled={disabled}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}
