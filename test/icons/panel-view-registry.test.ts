// @vitest-environment node
// Unit tests for PanelViewRegistry — register → list → order preserved (#502).

import { describe, test, expect, beforeEach } from 'vitest'
import { PanelViewRegistryClass, type PanelViewEntry } from '../../electron-renderer/primitives/ui/PanelViewRegistry'
import { PagePanelIcon, StructureIcon } from '../../electron-renderer/primitives/icons/index.ts'

function mockEntry(partial: Partial<PanelViewEntry> & Pick<PanelViewEntry, 'id'>): PanelViewEntry {
  return {
    group: 'library',
    priority: 10,
    commandId: `toggle-${partial.id}`,
    Icon: PagePanelIcon,
    ...partial,
  }
}

describe('PanelViewRegistry', () => {
  let registry: PanelViewRegistryClass

  beforeEach(() => {
    registry = new PanelViewRegistryClass()
  })

  test('register then getViews returns the entry', () => {
    registry.register(mockEntry({ id: 'pages' }))
    const views = registry.getViews({ definitionOpen: false })
    expect(views).toHaveLength(1)
    expect(views[0].id).toBe('pages')
  })

  test('getViews preserves registration order by priority ascending', () => {
    registry.register(mockEntry({ id: 'components', group: 'library', priority: 40, Icon: StructureIcon }))
    registry.register(mockEntry({ id: 'pages', group: 'library', priority: 10 }))
    registry.register(mockEntry({ id: 'structure', group: 'library', priority: 20, Icon: StructureIcon }))

    const ids = registry.getViews({ definitionOpen: false }).map((e) => e.id)
    expect(ids).toEqual(['pages', 'structure', 'components'])
  })

  test('getViews filters entries where visibleFor returns false', () => {
    registry.register(mockEntry({ id: 'pages', visibleFor: () => true }))
    registry.register(
      mockEntry({
        id: 'prop-schema',
        group: 'definition',
        priority: 0,
        visibleFor: () => false,
      }),
    )

    const ids = registry.getViews({ definitionOpen: true }).map((e) => e.id)
    expect(ids).toEqual(['pages'])
  })

  test('visibleFor receives the query context', () => {
    let captured: unknown
    registry.register(
      mockEntry({
        id: 'prop-schema',
        group: 'definition',
        priority: 0,
        visibleFor: (ctx) => {
          captured = ctx
          return ctx.definitionOpen
        },
      }),
    )

    const ctx = { definitionOpen: true }
    registry.getViews(ctx)
    expect(captured).toBe(ctx)
  })

  test('getRailGroups groups visible views in stable group order', () => {
    registry.register(mockEntry({ id: 'history', group: 'history', priority: 90 }))
    registry.register(mockEntry({ id: 'pages', group: 'library', priority: 10 }))
    registry.register(mockEntry({ id: 'structure', group: 'library', priority: 20, Icon: StructureIcon }))
    registry.register(mockEntry({ id: 'framework', group: 'design', priority: 50 }))
    registry.register(
      mockEntry({
        id: 'prop-schema',
        group: 'definition',
        priority: 0,
        visibleFor: (ctx) => ctx.definitionOpen,
      }),
    )

    const closed = registry.getRailGroups({ definitionOpen: false }).map((g) => g.map((t) => t.id))
    expect(closed).toEqual([['pages', 'structure'], ['framework'], ['history']])

    const open = registry.getRailGroups({ definitionOpen: true }).map((g) => g.map((t) => t.id))
    expect(open).toEqual([['prop-schema'], ['pages', 'structure'], ['framework'], ['history']])
  })

  test('a footer slot stays out of the grouped rail and is listed as a footer tab', () => {
    registry.register(mockEntry({ id: 'pages', priority: 10 }))
    registry.register(mockEntry({ id: 'tours', slot: 'footer', priority: 100, commandId: 'showTours' }))
    expect(registry.getRailGroups({ definitionOpen: false }).flat().map((tab) => tab.id)).toEqual(['pages'])
    expect(registry.getFooterTabs({ definitionOpen: false }).map((tab) => tab.id)).toEqual(['tours'])
    expect(registry.getRegistered().map((entry) => entry.id)).toEqual(['pages', 'tours'])
  })

  test('re-registering the same id replaces the entry', () => {
    registry.register(mockEntry({ id: 'pages', priority: 10, commandId: 'a' }))
    registry.register(mockEntry({ id: 'pages', priority: 99, commandId: 'b' }))
    const entry = registry.getViews({ definitionOpen: false })[0]
    expect(entry.commandId).toBe('b')
    expect(entry.priority).toBe(99)
  })
})
