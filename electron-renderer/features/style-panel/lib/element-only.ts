import { isElementClass, type ElementClass } from '../../../../shared/elementClass.ts'
import { getsElementClass } from '../../../../engine/page/elementClasses.ts'

export type ElementOnlyAction =
  | { kind: 'mint' }
  | { kind: 'select'; className: ElementClass }
  | { kind: 'disabled'; reason: string }

export const COMPONENT_ROOT_REASON = 'A component sets its own root class. Open the component to style its root.'

export function elementOnlyAction(nodeKind: string | undefined, ownClasses: readonly string[]): ElementOnlyAction {
  if (nodeKind === 'component') return { kind: 'disabled', reason: COMPONENT_ROOT_REASON }
  const className = ownClasses.find(isElementClass)
  return className ? { kind: 'select', className } : { kind: 'mint' }
}

export function mintsOnFirstEdit(node: { kind: string; name?: string | undefined } | null | undefined, classes: readonly string[]): boolean {
  return !!node && getsElementClass(node, () => false) && classes.length === 0
}
