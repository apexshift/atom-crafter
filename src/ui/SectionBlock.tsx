import { useState } from 'react'
import type { ReactNode } from 'react'

type Props = {
  label: string
  children: ReactNode
  defaultOpen?: boolean
  headerAction?: ReactNode
  mark?: 'own' | 'other' | null
  onRename?: (next: string) => void
  renameAriaLabel?: string
}

export default function SectionBlock({ label, children, defaultOpen = false, headerAction, mark = null, onRename, renameAriaLabel = 'Section name' }: Props) {
  const [open, setOpen] = useState(defaultOpen)
  const toggle = () => setOpen((v) => !v)

  return (
    <div className={`section-block ${open ? '' : 'is-collapsed'}`}>
      <div className="section-block-header">
        {onRename ? (
          <input
            className="section-block-title-input"
            aria-label={renameAriaLabel}
            value={label}
            spellCheck={false}
            onChange={(event) => onRename(event.target.value)}
          />
        ) : (
          <button type="button" className="section-block-toggle" aria-expanded={open} onClick={toggle}>
            <span className="section-block-title">{label}</span>
          </button>
        )}
        {headerAction}
        {!open && mark ? (
          <span
            className={`section-block-dot ${mark === 'own' ? 'is-own' : ''}`}
            role="img"
            aria-label={mark === 'own' ? `${label} has styles on this selector` : `${label} has styles from another selector`}
          />
        ) : null}
        <button
          type="button"
          className="section-block-chevron-btn"
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
          onClick={toggle}
        >
          <svg className="section-block-chevron" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4.2 6.2 8 10l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      {open && <div className="section-block-body">{children}</div>}
    </div>
  )
}
