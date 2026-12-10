#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FEATURE_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const IMPORT_LINE =
  /^import \{ featureId as (feature[A-Z][A-Za-z0-9]*) \} from '\.\.\/features\/([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\/feature\.ts';$/;
const REGISTRY_LINE = 'electron-renderer/app/loadFeatures.ts has an unexpected line';

function featureNameError(name) {
  if (name.length === 0) return 'invalid feature name: empty';
  if (name.length > 48) return 'invalid feature name: longer than 48 characters';
  if (/[A-Z]/.test(name)) return 'invalid feature name: uppercase';
  if (name.includes('_')) return 'invalid feature name: underscore';
  if (name.includes('/') || name.includes('\\')) return 'invalid feature name: slash';
  if (name.startsWith('-') || name.endsWith('-')) return 'invalid feature name: leading or trailing hyphen';
  if (name.includes('--')) return 'invalid feature name: doubled hyphen';
  if (/^[0-9]/.test(name)) return 'invalid feature name: leading digit';
  if (!FEATURE_NAME.test(name)) return `invalid feature name '${name}'`;
  return null;
}

function bindingFor(name) {
  const body = name
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return `feature${body}`;
}

function featureSource(name) {
  return `export const featureId = '${name}';\n`;
}

function readmeSource(name) {
  return [
    `# ${name}`,
    '',
    `This directory owns the ${name} feature.`,
    '',
    'A file here does not import another feature directory, `electron`, or `electron-main`.',
    '',
  ].join('\n');
}

function renderRegistry(names) {
  const sorted = [...names].sort();
  const imports = sorted.map(
    (name) => `import { featureId as ${bindingFor(name)} } from '../features/${name}/feature.ts';`,
  );
  const list = sorted.map((name) => bindingFor(name)).join(', ');
  const exportLine =
    sorted.length === 0
      ? 'export const registeredFeatureIds = [] as const;'
      : `export const registeredFeatureIds = [${list}] as const;`;
  const body = sorted.length === 0 ? [exportLine] : [...imports, '', exportLine];
  return `${body.join('\n')}\n`;
}

function parseCli(argv) {
  const positionals = [];
  let root = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--root') {
      const value = argv[i + 1];
      if (value === undefined || value === '' || value.startsWith('-')) {
        return { ok: false, error: '--root needs a directory' };
      }
      if (root !== null) return { ok: false, error: '--root was given twice' };
      root = value;
      i += 1;
      continue;
    }
    if (arg.startsWith('-')) return { ok: false, error: `unknown flag ${arg}` };
    positionals.push(arg);
  }
  if (positionals.length === 0) return { ok: false, error: 'missing feature name' };
  if (positionals.length > 1) return { ok: false, error: `unexpected argument ${positionals[1]}` };
  const nameError = featureNameError(positionals[0]);
  if (nameError) return { ok: false, error: nameError };
  return { ok: true, name: positionals[0], root };
}

function exportLine(names) {
  const rendered = renderRegistry(names);
  const lines = rendered.endsWith('\n') ? rendered.slice(0, -1).split('\n') : rendered.split('\n');
  return lines[lines.length - 1];
}

function parseRegistry(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const names = [];
  let foundExport = null;
  for (const line of lines) {
    if (line === '') continue;
    const match = IMPORT_LINE.exec(line);
    if (match) {
      const binding = match[1];
      const name = match[2];
      if (binding !== bindingFor(name) || featureNameError(name) || names.includes(name)) {
        return { ok: false, error: REGISTRY_LINE };
      }
      names.push(name);
      continue;
    }
    if (foundExport !== null) return { ok: false, error: REGISTRY_LINE };
    foundExport = line;
  }
  if (foundExport !== exportLine(names)) return { ok: false, error: REGISTRY_LINE };
  return { ok: true, names };
}

function planFeature(root, name) {
  const featureDir = path.join(root, 'electron-renderer', 'features', name);
  if (existsSync(featureDir)) {
    const featureFile = path.join(featureDir, 'feature.ts');
    const current = existsSync(featureFile) ? readFileSync(featureFile, 'utf8') : null;
    if (current !== featureSource(name)) {
      return {
        ok: false,
        error: `electron-renderer/features/${name}/feature.ts is missing or is not the scaffold`,
      };
    }
  }
  const registryFile = path.join(root, 'electron-renderer', 'app', 'loadFeatures.ts');
  let names = [];
  if (existsSync(registryFile)) {
    const parsed = parseRegistry(readFileSync(registryFile, 'utf8'));
    if (!parsed.ok) return parsed;
    names = parsed.names;
  }
  if (!names.includes(name)) names = [...names, name];
  return { ok: true, names };
}

function writeAtomic(filePath, contents) {
  const folder = path.dirname(filePath);
  mkdirSync(folder, { recursive: true });
  const tmp = path.join(folder, `.${path.basename(filePath)}.${process.pid}.tmp`);
  try {
    writeFileSync(tmp, contents);
    renameSync(tmp, filePath);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}

function applyFeature(root, name, names) {
  const featureDir = path.join(root, 'electron-renderer', 'features', name);
  writeAtomic(path.join(featureDir, 'feature.ts'), featureSource(name));
  writeAtomic(path.join(featureDir, 'README.md'), readmeSource(name));
  writeAtomic(path.join(root, 'electron-renderer', 'app', 'loadFeatures.ts'), renderRegistry(names));
}

function main() {
  const parsed = parseCli(process.argv.slice(2));
  if (!parsed.ok) {
    console.error(parsed.error);
    process.exit(1);
  }
  const root = path.resolve(parsed.root ?? fileURLToPath(new URL('..', import.meta.url)));
  const planned = planFeature(root, parsed.name);
  if (!planned.ok) {
    console.error(planned.error);
    process.exit(1);
  }
  applyFeature(root, parsed.name, planned.names);
}

const cliArg = process.argv[1];
if (cliArg && import.meta.url === pathToFileURL(cliArg).href) {
  main();
}
