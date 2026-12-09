// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { TIMER_ALLOW_PATH, timerBanMessage } from '../../scripts/timer-hosts.mjs';
import { fileHasTimerCall, findTimerFiles } from '../../scripts/timer-ratchet.mjs';
import { debounce, delay, idle, nextFrame } from '../../electron-renderer/framework';

let dir: string;

afterEach(() => {
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

function makeFile(rel: string, contents: string) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, contents);
}

describe('findTimerFiles', () => {
  it('names functions that exist', () => {
    const fns: Record<string, unknown> = { delay, debounce, nextFrame, idle };
    const message = timerBanMessage();
    for (const name of ['delay', 'debounce', 'nextFrame', 'idle']) {
      expect(typeof fns[name]).toBe('function');
      expect(message).toContain(name);
    }
    expect(message).toContain(TIMER_ALLOW_PATH);
  });

  it('counts a call that follows a template literal', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/after-template.ts', 'const id = `${name}`;\nsetTimeout(() => {}, 0);\n');

    expect(findTimerFiles(dir, ['src'])).toEqual(['src/after-template.ts']);
  });

  it('does not count a comment that only mentions setTimeout', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/note.ts', '// call setTimeout when the layout settles.\nexport const x = 1;\n');

    expect(findTimerFiles(dir, ['src'])).toEqual([]);
    expect(fileHasTimerCall('note.ts', '// call setTimeout when the layout settles.\n')).toBe(false);
  });

  it('does not count a string that only mentions setTimeout', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/quoted.ts', 'const text = "setTimeout(() => {}, 0)";\n');

    expect(findTimerFiles(dir, ['src'])).toEqual([]);
  });

  it('counts a file once when it calls setTimeout twice', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/twice.ts', 'setTimeout(() => {}, 0);\nsetTimeout(() => {}, 1);\n');

    expect(findTimerFiles(dir, ['src'])).toEqual(['src/twice.ts']);
  });

  it('skips electron-renderer/framework/schedule.ts and still counts electron-renderer/core/framework/schedule.ts', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('electron-renderer/framework/schedule.ts', 'setTimeout(() => {}, 0);\n');
    makeFile('electron-renderer/core/framework/schedule.ts', 'setTimeout(() => {}, 0);\n');

    expect(findTimerFiles(dir, ['electron-renderer'])).toEqual(['electron-renderer/core/framework/schedule.ts']);
  });

  it('counts window.setTimeout', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/windowed.ts', 'window.setTimeout(() => {}, 0);\n');

    expect(findTimerFiles(dir, ['src'])).toEqual(['src/windowed.ts']);
  });

  it('counts requestAnimationFrame and requestIdleCallback', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/frame.ts', 'requestAnimationFrame(() => {});\n');
    makeFile('src/idle.ts', 'requestIdleCallback(() => {});\n');

    expect(findTimerFiles(dir, ['src'])).toEqual(['src/frame.ts', 'src/idle.ts']);
  });

  it('ignores an identifier that is never called', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile(
      'src/alias.ts',
      'const setTimeout = 1;\nconst requestAnimationFrame = setTimeout;\nexport const x = requestAnimationFrame;\n',
    );

    expect(findTimerFiles(dir, ['src'])).toEqual([]);
  });

  it('only scans the given directories, and only script files', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));
    makeFile('src/a.ts', 'setTimeout(() => {}, 0);\n');
    makeFile('src/b.md', 'setTimeout(() => {}, 0);\n');
    makeFile('test/c.ts', 'setTimeout(() => {}, 0);\n');

    expect(findTimerFiles(dir, ['src'])).toEqual(['src/a.ts']);
  });

  it('tolerates a scan directory that does not exist', () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'timer-ratchet-'));

    expect(findTimerFiles(dir, ['src'])).toEqual([]);
  });
});
