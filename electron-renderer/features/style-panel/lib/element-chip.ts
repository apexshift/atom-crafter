import { isElementClass, type ElementClass } from '../../../../shared/elementClass.ts'
import { getsElementClass, type AcceptsClass } from '../../../../engine/page/elementClasses.ts'

export type ElementChip =
  | { kind: 'class'; className: ElementClass }
  | { kind: 'pending' }
  | { kind: 'classless-component'; componentName: string }
  | { kind: 'none' }

export function elementChipFor(
  node: { kind: string; name?: string | undefined } | null | undefined,
  classes: readonly string[],
  acceptsClass: AcceptsClass,
): ElementChip {
  if (!node) return { kind: 'none' }
  if (node.kind === 'component' && node.name !== undefined && !acceptsClass(node.name)) {
    return { kind: 'classless-component', componentName: node.name }
  }
  const className = classes.find(isElementClass)
  if (className) return { kind: 'class', className }
  return getsElementClass(node, acceptsClass) ? { kind: 'pending' } : { kind: 'none' }
}

export function hasElementChip(chip: ElementChip): chip is Extract<ElementChip, { kind: 'class' | 'pending' }> {
  return chip.kind === 'class' || chip.kind === 'pending'
}
