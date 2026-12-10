// consumer: clears the Design System manager view when the project is not entitled
// Design System stays off the manager when the open project is not entitled.

export const DESIGN_SYSTEM_VIEW = 'design-system';

export function viewWithoutDesignSystem(view: string | null, entitled: boolean): string | null {
  if (!entitled && view === DESIGN_SYSTEM_VIEW) return null;
  return view;
}
