// Shared compare for the lint and test-typecheck ratchets.
//
// A category is an ESLint rule id or a TS error code. Each category has its
// own max in scripts/check-ratchet.baseline.json. A missing key means 0, so a
// new rule or a new error code fails. One category falling does not pay for
// another rising. When a count falls, the command still passes and names the
// new number to write into the baseline.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const BASELINE_REL = 'scripts/check-ratchet.baseline.json';

export function baselinePath() {
  return fileURLToPath(new URL('./check-ratchet.baseline.json', import.meta.url));
}

export function parseBaseline(parsed) {
  if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`check ratchet: ${BASELINE_REL} must be an object`);
  }
  return {
    lint: section(parsed.lint, 'lint'),
    typecheck: section(parsed.typecheck, 'typecheck'),
  };
}

function section(value, name) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`check ratchet: "${name}" must be an object of counts`);
  }
  for (const [key, count] of Object.entries(value)) {
    if (!Number.isInteger(count) || count < 0) {
      throw new Error(`check ratchet: ${name}.${key} must be a non-negative integer`);
    }
  }
  return value;
}

export function readBaseline() {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(baselinePath(), 'utf8'));
  } catch (err) {
    throw new Error(`check ratchet: cannot read ${BASELINE_REL} (${err.message})`);
  }
  return parseBaseline(parsed);
}

// tsc prints one `error TSxxxx:` header per diagnostic. Continuation lines
// are indented and do not repeat that header.
export function countTsDiagnostics(output) {
  const counts = {};
  for (const match of output.matchAll(/error (TS\d+):/g)) {
    const code = match[1];
    counts[code] = (counts[code] ?? 0) + 1;
  }
  return counts;
}

// ESLint's JSON formatter. Severity 2 is an error. Warnings stay out of the
// counts, matching `eslint .` (warnings do not fail the command).
export function countEslintResults(results) {
  if (!Array.isArray(results)) {
    throw new Error('lint ratchet: eslint JSON was not a file list');
  }
  const counts = {};
  const details = [];
  let reported = 0;
  for (const file of results) {
    reported += file.errorCount ?? 0;
    for (const message of file.messages ?? []) {
      if (message.severity !== 2) continue;
      const ruleId = message.ruleId ?? '(fatal)';
      counts[ruleId] = (counts[ruleId] ?? 0) + 1;
      details.push({
        filePath: file.filePath,
        line: message.line ?? 0,
        column: message.column ?? 0,
        ruleId,
        message: message.message ?? '',
      });
    }
  }
  const summed = details.length;
  if (reported !== summed) {
    throw new Error(
      `lint ratchet: ESLint errorCount is ${reported} but ${summed} error messages were parsed`,
    );
  }
  return { counts, details };
}

export function totalCount(counts) {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

// A non-zero exit with nothing we know how to count is a broken tool, not a
// clean tree. Treating it as "lower the baseline" would make the gate pass
// when tsc or ESLint failed to run.
export function unexpectedFailure(status, diagnosticCount) {
  return status !== 0 && diagnosticCount === 0;
}

export function compareCounts(counts, baseline) {
  const overs = [];
  const unders = [];
  const keys = [...new Set([...Object.keys(counts), ...Object.keys(baseline)])].sort();
  for (const key of keys) {
    const count = counts[key] ?? 0;
    const hasBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
    const max = hasBaseline ? baseline[key] : 0;
    if (!Number.isInteger(count) || count < 0 || !Number.isInteger(max) || max < 0) {
      throw new Error(`check ratchet: "${key}" needs non-negative integer counts`);
    }
    if (count > max) overs.push({ key, count, max });
    else if (count < max) unders.push({ key, count, max });
  }
  return { ok: overs.length === 0, overs, unders };
}

export function report(label, counts, baseline) {
  const result = compareCounts(counts, baseline);
  const lines = [];
  for (const { key, count, max } of result.overs) {
    lines.push(`${label} ratchet: ${key} is ${count}, baseline is ${max}.`);
  }
  for (const { key, count, max } of result.unders) {
    const lock = count === 0 ? '0 (remove the key)' : String(count);
    lines.push(
      `${label} ratchet: ${key} is ${count}, baseline is ${max}. ` +
        `Lower "${label}.${key}" in ${BASELINE_REL} to ${lock} to lock in the improvement.`,
    );
  }
  if (result.ok && result.unders.length === 0) {
    const noun = label === 'lint' ? 'errors' : 'diagnostics';
    const breakdown = Object.keys(counts)
      .sort()
      .map((key) => `  ${key} ${counts[key]}`)
      .join('\n');
    lines.push(
      `${label} ratchet: ${totalCount(counts)} ${noun}, matching baseline.` +
        (breakdown ? `\n${breakdown}` : ''),
    );
  }
  if (!result.ok) {
    const noun = label === 'lint' ? 'error' : 'diagnostic';
    lines.push(
      `${label} ratchet: a category went up. Fix the new ${noun}, or raise that baseline in a one-line change with a reason.`,
    );
  }
  return { ...result, lines };
}
