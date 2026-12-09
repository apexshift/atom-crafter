#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  countTsDiagnostics,
  totalCount,
  unexpectedFailure,
} from './count-ratchet.mjs';

export const BASELINE_REL = 'scripts/renderer-tsc-ratchet.baseline.json';

const TSC_ARGS = [
  'exec',
  'tsc',
  '-p',
  'tsconfig.renderer.json',
  '--noEmit',
  '--pretty',
  'false',
  '--incremental',
  '--tsBuildInfoFile',
  '.cache/renderer.tsbuildinfo',
];

export function parseRendererBaseline(parsed) {
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`renderer tsc ratchet: ${BASELINE_REL} must be an object`);
  }
  const { maxCount } = parsed;
  if (!Number.isInteger(maxCount) || maxCount < 0) {
    throw new Error(`renderer tsc ratchet: "maxCount" must be a non-negative integer`);
  }
  return { maxCount };
}

export function readRendererBaseline() {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(baselinePath(), 'utf8'));
  } catch (err) {
    throw new Error(`renderer tsc ratchet: cannot read ${BASELINE_REL} (${err.message})`);
  }
  return parseRendererBaseline(parsed);
}

const require = createRequire(import.meta.url);

export function syntacticDiagnosticCount(configFile = 'tsconfig.renderer.json') {
  const ts = require('typescript');
  const configPath = path.resolve(configFile);
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) return 1;
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath));
  const host = ts.createCompilerHost(parsed.options, true);
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: { ...parsed.options, noEmit: true },
    host,
  });
  return program.getSyntacticDiagnostics().length;
}

export function rendererVerdict(count, maxCount, checkerStopped = false) {
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(maxCount) || maxCount < 0) {
    throw new Error('renderer tsc ratchet: counts must be non-negative integers');
  }
  if (checkerStopped) {
    return {
      ok: false,
      lines: [
        `renderer tsc ratchet: a parse error stopped the checker. The total ${count} is not the type-error census.`,
        'Fix the parse error before trusting this total.',
      ],
    };
  }
  if (count > maxCount) {
    return {
      ok: false,
      lines: [
        `renderer tsc ratchet: ${count} diagnostics, baseline is ${maxCount}.`,
        `electron-renderer/ stops gaining type errors. Fix the new diagnostic, or raise "maxCount" in ${BASELINE_REL} with a reason.`,
      ],
    };
  }
  if (count < maxCount) {
    return {
      ok: true,
      lines: [
        `renderer tsc ratchet: ${count} diagnostics, baseline is ${maxCount}. ` +
          `Lower the baseline by setting "maxCount" in ${BASELINE_REL} to ${count}.`,
      ],
    };
  }
  return {
    ok: true,
    lines: [`renderer tsc ratchet: ${count} diagnostics, matching baseline.`],
  };
}

export function runRendererRatchet() {
  const { maxCount } = readRendererBaseline();
  const result = spawnSync('pnpm', TSC_ARGS, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) {
    return {
      exitCode: 1,
      lines: [`renderer tsc ratchet: tsc failed to start (${result.error.message}).`],
      showOutput: false,
      output: '',
    };
  }
  const status = result.status ?? 1;
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const counts = countTsDiagnostics(output);
  const count = totalCount(counts);
  if (unexpectedFailure(status, count)) {
    return {
      exitCode: status || 1,
      lines: [`renderer tsc ratchet: tsc exited ${status} but reported no diagnostics.`],
      showOutput: true,
      output,
    };
  }
  const checkerStopped = count < maxCount && syntacticDiagnosticCount() > 0;
  const verdict = rendererVerdict(count, maxCount, checkerStopped);
  return {
    exitCode: verdict.ok ? 0 : 1,
    lines: verdict.lines,
    showOutput: !verdict.ok,
    output,
  };
}

function baselinePath() {
  return fileURLToPath(new URL('./renderer-tsc-ratchet.baseline.json', import.meta.url));
}

function main() {
  const result = runRendererRatchet();
  const write = result.exitCode === 0 ? console.log : console.error;
  if (result.lines.length > 0) write(result.lines.join('\n'));
  if (result.showOutput && result.output) {
    process.stderr.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
  }
  process.exit(result.exitCode);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
