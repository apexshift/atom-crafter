// Per-prop edit permissions. In advanced mode (generics, imported type,
// multiple declarations, complex destructure) the panel can display props
// but must not attempt to rewrite their type declarations.

import type { PropertyEditing } from '../../shared/componentProperties.ts';

/** Returns the editing permission for a prop given the panel's advanced state. */
export function getPropertyEditing(advanced: boolean): PropertyEditing {
  return advanced ? 'restricted' : 'editable';
}
