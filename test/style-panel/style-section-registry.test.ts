// @vitest-environment node
// Unit tests for StyleSectionRegistry — register, query, visibleFor filter.

import { describe, test, expect, beforeEach } from 'vitest'
import { StyleSectionRegistry, StyleSectionRegistryClass, type StyleSectionEntry } from '../../electron-renderer/features/style-panel/StyleSectionRegistry'
import { makeTestCtx } from '../helpers/stylePanel'

// Eager-load every *Section.tsx so module-level registrations hit the singleton.
import '../../electron-renderer/features/style-panel/loadStyleSections'

describe('StyleSectionRegistry', () => {
  let registry: InstanceType<typeof StyleSectionRegistryClass>

  beforeEach(() => {
    registry = new StyleSectionRegistryClass()
  })

  test('register then getSections returns the entry', () => {
    const MockComp = () => null
    registry.register({
      id: 'size',
      priority: 10,
      component: MockComp,
      visibleFor: () => true,
    })
    const ctx = makeTestCtx()
    const sections = registry.getSections(ctx)
    expect(sections).toHaveLength(1)
    expect(sections[0].id).toBe('size')
  })

  test('getSections sorts by priority ascending', () => {
    const MockComp = () => null
    registry.register({ id: 'effects', priority: 90, component: MockComp, visibleFor: () => true })
    registry.register({ id: 'size', priority: 30, component: MockComp, visibleFor: () => true })
    registry.register({ id: 'layout', priority: 20, component: MockComp, visibleFor: () => true })

    const ctx = makeTestCtx()
    const ids = registry.getSections(ctx).map(e => e.id)
    expect(ids).toEqual(['layout', 'size', 'effects'])
  })

  test('getSections filters entries where visibleFor returns false', () => {
    const MockComp = () => null
    registry.register({ id: 'size', priority: 10, component: MockComp, visibleFor: () => true })
    registry.register({ id: 'flex-child', priority: 5, component: MockComp, visibleFor: () => false })

    const ctx = makeTestCtx()
    const sections = registry.getSections(ctx)
    expect(sections.map(e => e.id)).toEqual(['size'])
  })

  test('visibleFor receives the context value', () => {
    const MockComp = () => null
    let capturedCtx: unknown
    registry.register({
      id: 'typography',
      priority: 60,
      component: MockComp,
      visibleFor: (ctx) => { capturedCtx = ctx; return true },
    })

    const ctx = makeTestCtx()
    registry.getSections(ctx)
    expect(capturedCtx).toBe(ctx)
  })

  test('getSectionEntry returns the registered entry by id', () => {
    const MockComp = () => null
    registry.register({ id: 'spacing', priority: 40, component: MockComp, visibleFor: () => true })
    const entry = registry.getSectionEntry('spacing')
    expect(entry).toBeDefined()
    expect(entry!.component).toBe(MockComp)
  })

  test('getSectionEntry returns undefined for unknown id', () => {
    expect(registry.getSectionEntry('size')).toBeUndefined()
  })

  test('re-registering the same id replaces the entry', () => {
    const CompA = () => null
    const CompB = () => null
    registry.register({ id: 'size', priority: 10, component: CompA, visibleFor: () => true })
    registry.register({ id: 'size', priority: 99, component: CompB, visibleFor: () => true })

    const entry = registry.getSectionEntry('size')
    expect(entry!.component).toBe(CompB)
    expect(entry!.priority).toBe(99)
  })

  test('the production registry has all expected sections in priority order', () => {
    const ctx = makeTestCtx()
    const ids = StyleSectionRegistry.getSections(ctx).map(e => e.id)
    // Matches SECTIONS taxonomy order (outside-in CSS write order).
    expect(ids).toEqual([
      'flex-child', 'position', 'layout', 'size', 'spacing',
      'typography', 'backgrounds', 'borders', 'effects',
    ])
  })
})
