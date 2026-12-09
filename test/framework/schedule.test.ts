// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debounce, delay, idle, nextFrame } from '../../electron-renderer/framework';

const savedAnimationFrame = globalThis.requestAnimationFrame;
const savedCancelAnimationFrame = globalThis.cancelAnimationFrame;
const savedIdleCallback = globalThis.requestIdleCallback;
const savedCancelIdleCallback = globalThis.cancelIdleCallback;

afterEach(() => {
  vi.useRealTimers();
  restoreAnimationFrame();
  restoreIdleCallback();
});

function restoreAnimationFrame() {
  if (typeof savedAnimationFrame === 'function') globalThis.requestAnimationFrame = savedAnimationFrame;
  else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
  if (typeof savedCancelAnimationFrame === 'function') globalThis.cancelAnimationFrame = savedCancelAnimationFrame;
  else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
}

function restoreIdleCallback() {
  if (typeof savedIdleCallback === 'function') globalThis.requestIdleCallback = savedIdleCallback;
  else Reflect.deleteProperty(globalThis, 'requestIdleCallback');
  if (typeof savedCancelIdleCallback === 'function') globalThis.cancelIdleCallback = savedCancelIdleCallback;
  else Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
}

function installFrames() {
  const stored = new Map<number, FrameRequestCallback>();
  const live = new Set<number>();
  let nextId = 1;
  globalThis.requestAnimationFrame = (callback) => {
    const id = nextId;
    nextId += 1;
    stored.set(id, callback);
    live.add(id);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    live.delete(id);
  };
  return {
    fireLive(timestamp: number) {
      for (const id of [...live]) stored.get(id)?.(timestamp);
    },
    fireStored(timestamp: number) {
      for (const callback of stored.values()) callback(timestamp);
    },
  };
}

function installIdle() {
  const stored = new Map<number, IdleRequestCallback>();
  const live = new Set<number>();
  let nextId = 1;
  globalThis.requestIdleCallback = (callback) => {
    const id = nextId;
    nextId += 1;
    stored.set(id, callback);
    live.add(id);
    return id;
  };
  globalThis.cancelIdleCallback = (id) => {
    live.delete(id);
  };
  const deadline: IdleDeadline = { didTimeout: false, timeRemaining: () => 1 };
  return {
    fireLive() {
      for (const id of [...live]) stored.get(id)?.(deadline);
    },
    fireStored() {
      for (const callback of stored.values()) callback(deadline);
    },
  };
}

describe('delay', () => {
  it('waits out ms and stays quiet when cancelled', () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    delay(() => {
      ran.push('a');
    }, 10);
    vi.advanceTimersByTime(9);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['a']);

    const stop = delay(() => {
      ran.push('b');
    }, 10);
    stop();
    vi.advanceTimersByTime(10);
    expect(ran).toEqual(['a']);
  });
});

describe('debounce', () => {
  it('fires once with the latest args after the quiet period', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const run = debounce((value: number) => {
      seen.push(value);
    }, 10);
    run(1);
    vi.advanceTimersByTime(9);
    expect(seen).toEqual([]);
    run(2);
    vi.advanceTimersByTime(9);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([2]);
  });

  it('stays quiet after cancel', () => {
    vi.useFakeTimers();
    const seen: number[] = [];
    const run = debounce((value: number) => {
      seen.push(value);
    }, 10);
    run(1);
    run.cancel();
    vi.advanceTimersByTime(10);
    expect(seen).toEqual([]);
  });
});

describe('nextFrame', () => {
  it('delivers the host timestamp', () => {
    const frames = installFrames();
    const seen: number[] = [];
    nextFrame((timestamp) => {
      seen.push(timestamp);
    });
    frames.fireLive(42);
    expect(seen).toEqual([42]);
  });

  it('stays quiet after cancel when the host drops the id or still fires it', () => {
    const frames = installFrames();
    const seen: number[] = [];
    const stop = nextFrame((timestamp) => {
      seen.push(timestamp);
    });
    stop();
    frames.fireLive(7);
    frames.fireStored(7);
    expect(seen).toEqual([]);
  });
});

describe('idle', () => {
  it('delivers the callback', () => {
    const host = installIdle();
    const ran: string[] = [];
    idle(() => {
      ran.push('ran');
    });
    expect(ran).toEqual([]);
    host.fireLive();
    expect(ran).toEqual(['ran']);
  });

  it('stays quiet after cancel when the host drops the id or still fires it', () => {
    const host = installIdle();
    const ran: string[] = [];
    const stop = idle(() => {
      ran.push('ran');
    });
    stop();
    host.fireLive();
    host.fireStored();
    expect(ran).toEqual([]);
  });

  it('uses a 1ms delay when requestIdleCallback is absent, and cancel keeps it quiet', () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
    const ran: string[] = [];
    idle(() => {
      ran.push('ran');
    });
    vi.advanceTimersByTime(0);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['ran']);

    const stop = idle(() => {
      ran.push('late');
    });
    stop();
    vi.advanceTimersByTime(1);
    expect(ran).toEqual(['ran']);
  });
});
