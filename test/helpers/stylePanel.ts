import type { StylePanelContextValue } from '../../electron-renderer/features/style-panel/StylePanelContext'
import type { ResolvedProp } from '../../electron-renderer/features/style-panel/lib/resolved'
import { bp } from './breakpoints'

export function makeTestCtx(overrides?: Partial<StylePanelContextValue>): StylePanelContextValue {
  return {
    read: () => undefined,
    busy: false,
    setProp: () => {},
    clearProp: () => {},
    liveSetProp: () => {},
    onProvenance: () => {},
    onSelectSelector: () => {},
    activeSelector: '',
    sourceSel: null,
    editingBreakpoint: bp('xxl'),
    effectiveSource: 'embed',
    embedList: [],
    ...overrides,
  }
}

export function makeTestResolvedProp(prop: string, value: string): ResolvedProp {
  const contributor = {
    selectorText: '.x',
    value,
    important: false,
    specificity: [0, 1, 0] as const,
    layer: null,
    order: 0,
    ruleId: 'test',
    origin: 'embed' as const,
    isSelected: true,
    winning: true,
    complexOnly: false,
  }
  return {
    prop,
    source: 'selected',
    winner: contributor,
    overridden: false,
    contributors: [],
    selectedValue: { value, important: false },
  }
}
