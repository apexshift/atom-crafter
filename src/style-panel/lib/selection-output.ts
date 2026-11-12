// consumer: style-panel StyleCard CSS Output accordion — formats the CSS the
// panel is applying for the picked selector. Prefer the live PostCSS rule when
// one exists; otherwise synthesize from selected (blue) props in outside-in
// section order (native edits, or a selector with no rule yet).

import { PROPERTY_ORDER, SECTIONS, sectionOf } from './sections'
import type { ResolvedStyle } from './resolved'

const SECTION_INDEX = new Map(SECTIONS.map((section, index) => [section.id, index]))

function compareProps(a: string, b: string): number {
  const sectionA = SECTION_INDEX.get(sectionOf(a)) ?? Number.MAX_SAFE_INTEGER
  const sectionB = SECTION_INDEX.get(sectionOf(b)) ?? Number.MAX_SAFE_INTEGER
  if (sectionA !== sectionB) return sectionA - sectionB
  return (PROPERTY_ORDER.get(a) ?? Number.MAX_SAFE_INTEGER)
    - (PROPERTY_ORDER.get(b) ?? Number.MAX_SAFE_INTEGER)
}

function formatDecl(prop: string, value: string, important: boolean): string {
  return `  ${prop}: ${value}${important ? ' !important' : ''};`
}

/** CSS text for the Output accordion (read-only). */
export function formatSelectionOutput(
  resolved: ResolvedStyle,
  activeSelector: string,
): string {
  if (resolved.selectedRule) {
    return resolved.selectedRule.node.toString().trim()
  }

  const decls: { prop: string; value: string; important: boolean }[] = []
  for (const [prop, entry] of resolved.props) {
    if (entry.source !== 'selected' || !entry.selectedValue) continue
    decls.push({
      prop,
      value: entry.selectedValue.value,
      important: entry.selectedValue.important,
    })
  }
  decls.sort((a, b) => compareProps(a.prop, b.prop))

  const selector = activeSelector.trim() || '/* no selector */'
  if (!decls.length) {
    return selector.startsWith('/*')
      ? '/* No styles applied */'
      : `${selector} {\n}`
  }

  const body = decls.map((d) => formatDecl(d.prop, d.value, d.important)).join('\n')
  return `${selector} {\n${body}\n}`
}
