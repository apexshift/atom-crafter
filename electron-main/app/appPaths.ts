import { existsSync } from 'node:fs';
import path from 'node:path';

const moduleFile = typeof __filename === 'string' ? __filename : null;

export const MODULE_EXT = moduleFile ? path.extname(moduleFile) : '.ts';

function moduleDir(): string {
  if (!moduleFile) {
    throw new Error('This path is only known under CommonJS: the dist emit or the transpile hook.');
  }
  return path.dirname(moduleFile);
}

export function appRoot(): string {
  let dir = moduleDir();
  const root = path.parse(dir).root;
  for (;;) {
    if (existsSync(path.join(dir, 'package.json'))) return dir;
    if (dir === root) break;
    dir = path.dirname(dir);
  }
  throw new Error('appRoot walked to the filesystem root without finding package.json');
}

export const electronSourceDir = (): string => path.join(appRoot(), 'electron-main');

export function preloadPath(): string {
  return path.join(appRoot(), 'dist', 'electron-main', 'preload.js');
}

export function morphClientPath(): string {
  return path.join(appRoot(), 'dist', 'electron-main', 'morphClient.js');
}
