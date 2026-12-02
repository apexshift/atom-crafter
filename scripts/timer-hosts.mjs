export const BANNED_TIMER_CALLS = ['setTimeout', 'requestAnimationFrame', 'requestIdleCallback'];

export const TIMER_ALLOW_PATH = 'src/framework/schedule.ts';

export function timerBanMessage() {
  return `Raw timers in src/ are only allowed in ${TIMER_ALLOW_PATH}. Use delay, debounce, nextFrame, and idle from ${TIMER_ALLOW_PATH}.`;
}
