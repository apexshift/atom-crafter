export const APPROVED_EFFECT_HOOKS = ['useIpcSubscription', 'useDomListener', 'useCanvasMessage'];

export function useEffectBanMessage() {
  return `useEffect is only allowed in src/framework/. Use ${APPROVED_EFFECT_HOOKS.join(', ')}.`;
}
