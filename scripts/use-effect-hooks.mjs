export const BANNED_EFFECT_HOOKS = ['useEffect', 'useLayoutEffect', 'useInsertionEffect'];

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
  return `${BANNED_EFFECT_HOOKS.join(', ')} are only allowed in electron-renderer/framework/. Use ${APPROVED_EFFECT_HOOKS.join(', ')}.`;
}
