import { useState } from 'react'
import type { ReactNode } from 'react'
import { DragIcon, EyeIcon, EyeOffIcon, TrashIcon } from '../../primitives/icons/index.ts'

// A reusable layer stack (background image/gradient layers, text-shadow layers):
// drag-to-reorder, click a row to open its editor, and a hover-revealed Remove (trash)
// action. The grip/trash only show on row hover. Rendering of a row's preview + label
// is delegated via `renderRow`; the owner keeps the data model.

export type LayerListProps = {
  /** Number of rows (top layer first). */
  count: number
  busy: boolean
  ariaLabel: string
  /** The preview swatch/thumbnail + label for a row. */
  renderRow: (index: number) => { preview: ReactNode; label: ReactNode }
  /** Open the editor for a row; `el` is the row element to anchor the editor below. */
  onOpen: (index: number, el: HTMLElement) => void
  onReorder: (from: number, to: number) => void
  onRemove: (index: number) => void
  /** Whether a row is turned off — see lib/hideable.ts. Omit for no eye at all. */
  isHidden?: (index: number) => boolean
  onToggleHidden?: (index: number) => void
}

export default function LayerList({ count, busy, ariaLabel, renderRow, onOpen, onReorder, onRemove, isHidden, onToggleHidden }: LayerListProps) {
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState<number | null>(null)
  if (!count) return null
  return (
    <ul className="embed-editor_bg-layers" aria-label={ariaLabel}>
      {Array.from({ length: count }, (_, index) => {
        const { preview, label } = renderRow(index)
        const hidden = isHidden?.(index) ?? false
        return (
          <li
            key={index}
            className={`embed-editor_bg-layer ${dragOver === index ? 'is-drop-target' : ''} ${dragFrom === index ? 'is-dragging' : ''} ${hidden ? 'is-hidden' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragOver(index) }}
            onDrop={(event) => { event.preventDefault(); if (dragFrom != null) onReorder(dragFrom, index); setDragFrom(null); setDragOver(null) }}
          >
            <div className="embed-editor_bg-layer-row">
              <span
                className="embed-editor_bg-grip"
                draggable={!busy}
                onDragStart={(event) => { setDragFrom(index); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(index)) }}
                onDragEnd={() => { setDragFrom(null); setDragOver(null) }}
                title="Drag to reorder"
                aria-label="Drag to reorder"
              >
                <DragIcon className="embed-editor_bg-glyph" />
              </span>
              <button type="button" className="embed-editor_bg-layer-main" onClick={(e) => onOpen(index, e.currentTarget.closest<HTMLElement>('li') ?? e.currentTarget)} disabled={busy} title="Edit layer">
                {preview}
                <span className="embed-editor_bg-layer-label">{label}</span>
              </button>
              {onToggleHidden ? (
                <button
                  type="button"
                  className="embed-editor_bg-layer-action embed-editor_bg-layer-eye"
                  onClick={() => onToggleHidden(index)}
                  disabled={busy}
                  aria-pressed={hidden}
                  title={hidden ? 'Show' : 'Hide'}
                  aria-label={hidden ? 'Show layer' : 'Hide layer'}
                >
                  {hidden ? <EyeOffIcon className="embed-editor_bg-glyph" /> : <EyeIcon className="embed-editor_bg-glyph" />}
                </button>
              ) : null}
              <button type="button" className="embed-editor_bg-layer-action embed-editor_bg-layer-trash" onClick={() => onRemove(index)} disabled={busy} title="Remove layer" aria-label="Remove layer"><TrashIcon className="embed-editor_bg-glyph" /></button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
