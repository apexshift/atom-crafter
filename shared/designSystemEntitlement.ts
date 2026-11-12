// Design System entitlement is a fact on project meta. Missing or partial
// meta is not entitled.

export function designSystemEntitled(meta: unknown): boolean {
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return false;
  const version = Reflect.get(meta, 'version');
  const flag = Reflect.get(meta, 'designSystem');
  return version === 1 && flag === true;
}
