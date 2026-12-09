import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const dependencyCruiseBin = fileURLToPath(
  new URL('../node_modules/dependency-cruiser/bin/dependency-cruiser.mjs', import.meta.url),
);

export function repoCruiseOptions() {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  return {
    cwd: rootDir,
    configPath: path.join(rootDir, '.dependency-cruiser.cjs'),
    knownPath: path.join(rootDir, 'scripts', 'deps-known-violations.json'),
    roots: ['electron-renderer', 'electron-main', 'shared', 'frame'],
  };
}

export function runDependencyCruise(options) {
  const args = [
    ...options.roots,
    '--config',
    options.configPath,
    '--ignore-known',
    options.knownPath,
    '--output-type',
    options.outputType ?? 'err-long',
  ];
  const result = spawnSync(process.execPath, [dependencyCruiseBin, ...args], {
    cwd: options.cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) {
    return { status: 1, output: result.error.message };
  }
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runDependencyCruise(repoCruiseOptions());
  process.stdout.write(result.output);
  process.exit(result.status);
}
