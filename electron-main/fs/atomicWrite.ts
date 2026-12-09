import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type CrashPoint = 'temp' | 'fsync-file' | 'rename' | 'fsync-dir';

export class WriteCrashed extends Error {
  readonly after: CrashPoint;

  constructor(after: CrashPoint) {
    super(`Write crashed after ${after}.`);
    this.name = 'WriteCrashed';
    this.after = after;
  }
}

const RENAME_ATTEMPTS = 5;
const RENAME_WAIT_MS = 20;

function isCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function exclusiveWriteFlags(): number {
  const noFollow = fs.constants.O_NOFOLLOW;
  const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
  return typeof noFollow === 'number' ? flags | noFollow : flags;
}

function ioError(error: unknown): Error {
  if (error instanceof Error && error.message.length > 0) return new Error(error.message);
  return new Error('The write failed.');
}

function closeQuiet(fd: number): void {
  try {
    fs.closeSync(fd);
  } catch {
    return;
  }
}

function removeTemp(temp: string): void {
  try {
    fs.unlinkSync(temp);
  } catch {
    return;
  }
}

function writeAll(fd: number, bytes: Uint8Array): void {
  let offset = 0;
  while (offset < bytes.byteLength) {
    const written = fs.writeSync(fd, bytes, offset, bytes.byteLength - offset);
    if (written <= 0) throw new Error('The write failed.');
    offset += written;
  }
}

function copyTargetMode(target: string, temp: string): void {
  let mode: number;
  try {
    mode = fs.statSync(target).mode;
  } catch (error) {
    if (isCode(error, 'ENOENT')) return;
    throw error;
  }
  fs.chmodSync(temp, mode);
}

function waitForRename(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export function retryWindowsRename(
  op: () => void,
  wait: (ms: number) => void,
  platform: NodeJS.Platform = process.platform,
): void {
  for (let attempt = 0; attempt < RENAME_ATTEMPTS; attempt += 1) {
    try {
      op();
      return;
    } catch (error) {
      const locked = platform === 'win32' && (isCode(error, 'EPERM') || isCode(error, 'EBUSY'));
      if (!locked || attempt === RENAME_ATTEMPTS - 1) throw error;
      wait(RENAME_WAIT_MS);
    }
  }
}

function fsyncDirectory(directory: string): void {
  if (process.platform === 'win32') return;
  let fd: number | undefined;
  try {
    fd = fs.openSync(directory, fs.constants.O_RDONLY);
    fs.fsyncSync(fd);
  } catch {
    return;
  } finally {
    if (fd !== undefined) closeQuiet(fd);
  }
}

export function atomicWrite(
  target: string,
  bytes: Uint8Array,
  crashAfter?: CrashPoint,
  beforeRename?: () => void,
  beforeCreate?: () => void,
): void {
  if (beforeCreate) beforeCreate();
  const temp = path.join(path.dirname(target), `.acwrite-${crypto.randomUUID()}.tmp`);
  const fd = fs.openSync(temp, exclusiveWriteFlags());
  try {
    writeAll(fd, bytes);
  } catch (error) {
    closeQuiet(fd);
    removeTemp(temp);
    throw ioError(error);
  }
  if (crashAfter === 'temp') {
    closeQuiet(fd);
    throw new WriteCrashed('temp');
  }
  try {
    fs.fsyncSync(fd);
  } catch (error) {
    closeQuiet(fd);
    removeTemp(temp);
    throw ioError(error);
  }
  if (crashAfter === 'fsync-file') {
    closeQuiet(fd);
    throw new WriteCrashed('fsync-file');
  }
  closeQuiet(fd);
  const hold = process.env['AC_WRITE_HOLD_MS'];
  if (hold !== undefined && hold !== '') {
    const ms = Number(hold);
    if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  }
  try {
    copyTargetMode(target, temp);
  } catch (error) {
    removeTemp(temp);
    throw ioError(error);
  }
  try {
    beforeRename?.();
  } catch (error) {
    removeTemp(temp);
    throw error;
  }
  try {
    retryWindowsRename(() => {
      beforeRename?.();
      fs.renameSync(temp, target);
    }, waitForRename);
  } catch (error) {
    removeTemp(temp);
    throw error;
  }
  if (crashAfter === 'rename') throw new WriteCrashed('rename');
  fsyncDirectory(path.dirname(target));
  if (crashAfter === 'fsync-dir') throw new WriteCrashed('fsync-dir');
}
