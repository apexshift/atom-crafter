// consumer: style-panel sections self-register here; EmbedEditor queries it to render sections
import type { ComponentType, ReactNode } from 'react'
import type { SectionId } from './lib/sections'
import type { StylePanelContextValue } from './StylePanelContext'

export interface StyleSectionEntry {
  id: SectionId
  priority: number
  component: ComponentType
  visibleFor: (ctx: StylePanelContextValue) => boolean
  /** Factory for the header action element rendered next to the section collapse arrow. */
  headerAction?: () => ReactNode
  /** Re-key the component when the active selector changes, resetting its local state. */
  keyBySelector?: boolean
  /**
   * Props owned by this section's dedicated controls. Any remaining props in the
   * section bucket render as generic fallthrough rows under the controls.
   * Omit (or pass empty) when the section owns every prop in its bucket.
   */
  controlledProps?: ReadonlySet<string>
}

export class StyleSectionRegistryClass {
  private readonly _entries = new Map<SectionId, StyleSectionEntry>()

  register(entry: StyleSectionEntry): void {
    this._entries.set(entry.id, entry)
  }

  getSections(ctx: StylePanelContextValue): StyleSectionEntry[] {
    return [...this._entries.values()]
      .filter(e => e.visibleFor(ctx))
      .sort((a, b) => a.priority - b.priority)
  }

  getSectionEntry(id: SectionId): StyleSectionEntry | undefined {
    return this._entries.get(id)
  }
}

export const StyleSectionRegistry = new StyleSectionRegistryClass()
