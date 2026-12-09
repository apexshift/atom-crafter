export const APPROVED_EFFECT_HOOKS = ['useIpcSubscription', 'useDomListener', 'useCanvasMessage'];

export function useEffectBanMessage() {
  return `useEffect is only allowed in electron-renderer/framework/. Use ${APPROVED_EFFECT_HOOKS.join(', ')}.`;
}
