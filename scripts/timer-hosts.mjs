export const BANNED_TIMER_CALLS = ['setTimeout', 'requestAnimationFrame', 'requestIdleCallback'];

export const TIMER_ALLOW_PATH = 'electron-renderer/framework/schedule.ts';

export function timerBanMessage() {
  return `Raw timers in electron-renderer/ are only allowed in ${TIMER_ALLOW_PATH}. Use delay, debounce, nextFrame, and idle from ${TIMER_ALLOW_PATH}.`;
}
