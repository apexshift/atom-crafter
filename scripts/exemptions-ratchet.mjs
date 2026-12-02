#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkExemptions, utcToday } from './exemptions.mjs';

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    console.error(`exemptions ratchet: could not read ${path} (${err.message}).`);
    process.exit(1);
  }
}

function main() {
  const ledgerPath = process.argv[2] ?? fileURLToPath(new URL('../exemptions.json', import.meta.url));
  const baselinePath = process.argv[3] ?? fileURLToPath(new URL('./exemptions-ratchet.baseline.json', import.meta.url));
  const entries = readJson(ledgerPath);
  const baseline = readJson(baselinePath);
  const verdict = checkExemptions(entries, { maxCount: baseline.maxCount, today: utcToday() });
  const text = verdict.lines.join('\n');
  if (!verdict.ok) {
    console.error(text);
    process.exit(1);
  }
  console.log(text);
}

const cliArg = process.argv[1];
if (cliArg && import.meta.url === pathToFileURL(cliArg).href) {
  main();
}
