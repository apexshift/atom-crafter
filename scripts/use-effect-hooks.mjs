export const APPROVED_EFFECT_HOOKS = [
  'useSubscription',
  'useDomListener',
  'useCanvasMessage',
  'useObserver',
  'useDelay',
  'useLoad',
  'useExternalSync',
  'useBeforePaint',
  'useFocusOnMount',
];

export function useEffectBanMessage() {
  return `useEffect is only allowed in electron-renderer/framework/. Use ${APPROVED_EFFECT_HOOKS.join(', ')}.`;
}
