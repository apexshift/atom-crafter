// @vitest-environment jsdom
// welcomeBridge — renderer wrappers for welcome-screen project creation (#270).
//
// Seam: createAstroProject / createStarterProject / subscribeCreateLog. Maps the
// wizard's option shape onto window.avb and forwards create:log chunks.

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createAstroProject,
  createStarterProject,
  subscribeCreateLog,
} from '../src/welcomeBridge.ts';

describe('welcomeBridge', () => {
  beforeEach(() => {
    (window as any).avb = {
      createAstroProject: vi.fn(async () => ({ ok: true, installed: true })),
      createStarter: vi.fn(async () => ({ projectPath: '/tmp/sites/my-site' })),
      onCreateLog: vi.fn(() => () => {}),
    };
  });

  afterEach(() => {
    delete (window as any).avb;
  });

  test('createAstroProject maps directory→dir and forwards template/install/git/ai', async () => {
    await createAstroProject({
      directory: '/tmp/new-app',
      template: 'blog',
      install: false,
      git: true,
      ai: true,
    });

    expect((window as any).avb.createAstroProject).toHaveBeenCalledWith({
      dir: '/tmp/new-app',
      template: 'blog',
      install: false,
      git: true,
      ai: true,
    });
  });

  test('createStarterProject passes parentPath and name to createStarter', async () => {
    const result = await createStarterProject('/tmp/sites', 'clean-name');

    expect((window as any).avb.createStarter).toHaveBeenCalledWith({
      parentPath: '/tmp/sites',
      name: 'clean-name',
    });
    expect(result).toEqual({ projectPath: '/tmp/sites/my-site' });
  });

  test('subscribeCreateLog forwards string chunks and returns the unsubscribe', () => {
    const handlers: Array<(chunk: unknown) => void> = [];
    const unsub = vi.fn();
    (window as any).avb.onCreateLog = (cb: (chunk: unknown) => void) => {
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
