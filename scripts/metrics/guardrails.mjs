import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const ON_SEVERITIES = new Set(['error', 'warn', 1, 2]);

function fail(message) {
  console.error(message);
  const err = new Error(message);
  err.code = 'METRICS_FAIL';
  throw err;
}

function severityHead(severity) {
  return Array.isArray(severity) ? severity[0] : severity;
}

function isOn(severity) {
  return ON_SEVERITIES.has(severityHead(severity));
}

export function countLintRules(configs) {
  const names = new Set();
  for (const block of configs) {
    const rules = block && block.rules;
    if (!rules || typeof rules !== 'object' || Array.isArray(rules)) continue;
    for (const [name, severity] of Object.entries(rules)) {
      if (isOn(severity)) names.add(name);
    }
  }
  const rules = [...names].sort();
  return { count: rules.length, rules };
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isMaxCountBaseline(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 1 && keys[0] === 'maxCount' && isNonNegativeInteger(value.maxCount);
}

function isCountsBaseline(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== 'counts' || !isPlainObject(value.counts)) return false;
  for (const count of Object.values(value.counts)) {
    if (!isNonNegativeInteger(count)) return false;
  }
  return true;
}

function isGroupsBaseline(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  if (keys.length === 0) return false;
  for (const key of keys) {
    const group = value[key];
    if (!isPlainObject(group)) return false;
    for (const count of Object.values(group)) {
      if (!isNonNegativeInteger(count)) return false;
    }
  }
  return true;
}

export function readRatchetBaselines(rootDir) {
  const scriptsDir = path.join(rootDir, 'scripts');
  const names = readdirSync(scriptsDir)
    .filter((name) => name.endsWith('.baseline.json'))
    .sort();
  const entries = [];
  for (const name of names) {
    const file = `scripts/${name}`;
    let parsed;
    try {
      parsed = JSON.parse(readFileSync(path.join(scriptsDir, name), 'utf8'));
    } catch (err) {
      if (err && err.code === 'METRICS_FAIL') throw err;
      fail(`${file} JSON could not be parsed`);
    }
    if (isMaxCountBaseline(parsed)) {
      entries.push({ file, kind: 'maxCount', maxCount: parsed.maxCount });
    } else if (isCountsBaseline(parsed)) {
      entries.push({ file, kind: 'counts', counts: parsed.counts });
    } else if (isGroupsBaseline(parsed)) {
      entries.push({ file, kind: 'groups', groups: parsed });
    } else {
      fail(`${file} is not a maxCount baseline, a counts baseline, or a groups baseline`);
    }
  }
  return entries;
}
