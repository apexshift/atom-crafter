import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import IconButton from './IconButton'
import './HelpPopover.css'
import { QuestionIcon } from '../../icons/index.ts'

type Props = {
  /** Popover heading — usually the tool name. */
  title?: string
  /** The help content. */
  children: ReactNode
  /** Trigger aria-label / tooltip. Defaults to "Help". */
  label?: string
  className?: string
}

/**
 * A "?" icon button that opens an info popover (title + content). Reusable across
 * tools — pass different `children` for each tool's help. Closes on click-outside
 * or Escape.
 */
export default function HelpPopover({ title, children, label = 'Help', className }: Props) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey) // widget-local: Escape closes the help popover.
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className={['help-popover', className].filter(Boolean).join(' ')}>
      <IconButton size="sm" icon={<QuestionIcon />} label={label} onClick={() => setOpen((value) => !value)} />
      {open ? (
        <div className="help-popover_panel" role="dialog" aria-label={title ?? label}>
          {title ? <div className="help-popover_title">{title}</div> : null}
          <div className="help-popover_body">{children}</div>
        </div>
      ) : null}
    </div>
  )
}
