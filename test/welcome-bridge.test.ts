// @vitest-environment jsdom
// welcomeBridge — renderer wrappers for welcome-screen project creation (#270).
//
// Seam: createAstroProject / createStarterProject / subscribeCreateLog. Maps the
// wizard's option shape onto window.avb and forwards create:log chunks.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import type { MockedFunction } from 'vitest';
import {
  createAstroProject,
  createStarterProject,
  subscribeCreateLog,
} from '../src/welcomeBridge.ts';

type AvbMock = {
  createAstroProject: MockedFunction<(...args: unknown[]) => Promise<{ ok: boolean; installed: boolean }>>;
  createStarter: MockedFunction<(...args: unknown[]) => Promise<{ projectPath: string }>>;
  onCreateLog: ((cb: (chunk: unknown) => void) => () => void) | MockedFunction<(...args: unknown[]) => () => void>;
};
function getAvbMock(): AvbMock {
  const avb: unknown = window.avb;
  if (typeof avb !== 'object') throw new Error('expected object');
  if (avb === null) throw new Error('expected non-null');
  return avb as AvbMock;
}

describe('welcomeBridge', () => {
  beforeEach(() => {
    vi.stubGlobal('avb', {
      createAstroProject: vi.fn(async () => ({ ok: true, installed: true })),
      createStarter: vi.fn(async () => ({ projectPath: '/tmp/sites/my-site' })),
      onCreateLog: vi.fn(() => () => {}),
    });
  });

  afterEach(() => { vi.unstubAllGlobals(); });

  test('createAstroProject maps directory-->dir and forwards template/install/git/ai', async () => {
    await createAstroProject({
      directory: '/tmp/new-app',
      template: 'blog',
      install: false,
      git: true,
      ai: true,
    });

    expect(getAvbMock().createAstroProject).toHaveBeenCalledWith({
      dir: '/tmp/new-app',
      template: 'blog',
      install: false,
      git: true,
      ai: true,
    });
  });

  test('createStarterProject passes parentPath and name to createStarter', async () => {
    const result = await createStarterProject('/tmp/sites', 'clean-name');

    expect(getAvbMock().createStarter).toHaveBeenCalledWith({
      parentPath: '/tmp/sites',
      name: 'clean-name',
    });
    expect(result).toEqual({ projectPath: '/tmp/sites/my-site' });
  });

  test('subscribeCreateLog forwards string chunks and returns the unsubscribe', () => {
    const handlers: Array<(chunk: unknown) => void> = [];
    const unsub = vi.fn();
    getAvbMock().onCreateLog = (cb: (chunk: unknown) => void) => {
      handlers.push(cb);
      return unsub;
    };

    const seen: string[] = [];
    const off = subscribeCreateLog((chunk) => seen.push(chunk));

    handlers[0]('hello');
    handlers[0](42);
    expect(seen).toEqual(['hello', '42']);

    off();
    expect(unsub).toHaveBeenCalledTimes(1);
  });
});
