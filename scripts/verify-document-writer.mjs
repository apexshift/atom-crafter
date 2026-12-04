#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const specDir = path.join(root, 'engine/document');
const jarUrl = 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar';
const jarSha = '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88';
const bugs = {
  writeDespiteDisk: 'NoLostUpdate',
  dropIntent: 'EveryIntentOneOutcome',
  applyTwice: 'EveryIntentOneOutcome',
  staleRewrite: 'NoStaleRewrite',
};

function fail(message) {
  console.error(message);
  process.exit(2);
}

function bugArg() {
  const fromEnv = process.env.DOCUMENT_WRITER_BUG;
  const index = process.argv.indexOf('--bug');
  const fromArg = index === -1 ? undefined : process.argv[index + 1];
  const bug = fromArg ?? fromEnv;
  if (bug == null || bug === '') return null;
  if (!Object.hasOwn(bugs, bug)) fail(`unknown bug ${bug}`);
  return bug;
}

function javaBin() {
  const binary = process.env.JAVA ?? 'java';
  const probe = spawnSync(binary, ['-version'], { encoding: 'utf8' });
  const text = `${probe.stdout ?? ''}${probe.stderr ?? ''}`;
  if (probe.status === 0 && /version/.test(text)) return binary;
  fail('Java 11 or later is required. Set JAVA to the java binary.');
}

async function jarPath() {
  if (process.env.TLA2TOOLS) return process.env.TLA2TOOLS;
  const dest = path.join(root, 'node_modules/.cache/tlc/tla2tools-1.7.4.jar');
  mkdirSync(path.dirname(dest), { recursive: true });
  const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
  let bytes;
  try {
    bytes = readFileSync(dest);
  } catch {
    bytes = null;
  }
  if (bytes != null && digest(bytes) === jarSha) return dest;
  const response = await fetch(jarUrl);
  if (!response.ok) fail(`could not download tla2tools.jar (${response.status})`);
  const downloaded = Buffer.from(await response.arrayBuffer());
  if (digest(downloaded) !== jarSha) fail('tla2tools.jar checksum did not match 1.7.4');
  writeFileSync(dest, downloaded);
  return dest;
}

function configText(bug) {
  const source = readFileSync(path.join(specDir, 'DocumentWriter.cfg'), 'utf8');
  if (bug == null) return source;
  const next = source.replace(/CONSTANT Bug = "[^"]+"/, `CONSTANT Bug = "${bug}"`);
  if (next === source) fail('DocumentWriter.cfg has no Bug constant');
  return next;
}

function violated(text) {
  return text.match(/^Error: Invariant (\S+) is violated/m)?.[1] ?? null;
}

const bug = bugArg();
const java = javaBin();
const jar = await jarPath();
const work = mkdtempSync(path.join(tmpdir(), 'document-writer-'));
const cfg = path.join(work, 'check.cfg');
writeFileSync(cfg, configText(bug));
const run = spawnSync(
  java,
  [
    '-cp',
    jar,
    'tlc2.TLC',
    '-workers',
    '1',
    '-fp',
    '0',
    '-lncheck',
    'final',
    '-config',
    cfg,
    '-metadir',
    path.join(work, 'meta'),
    'DocumentWriter',
  ],
  { cwd: specDir, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
);
rmSync(work, { recursive: true, force: true });
const text = `${run.stdout ?? ''}${run.stderr ?? ''}`;
const broken = violated(text);
if (bug == null) {
  if (run.status !== 0 || broken != null) {
    console.error(text.trim());
    process.exit(run.status === 0 ? 1 : (run.status ?? 1));
  }
  console.log('DocumentWriter: NoLostUpdate, EveryIntentOneOutcome, NoStaleRewrite hold.');
  process.exit(0);
}
if (broken !== bugs[bug]) {
  console.error(text.trim());
  fail(`${bug} should break ${bugs[bug]}, TLC reported ${broken ?? 'no invariant violation'}`);
}
console.log(`${bug} breaks ${broken}.`);
process.exit(0);
