// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  hashShardCostRatio,
  loadShardWeights,
  shardCostRatio,
} from '../../scripts/shard-balance.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHARD_COUNT = 4;
const MAX_RATIO = 1.15;

function listTestFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listTestFiles(full));
      continue;
    }
    if (/\.test\.(ts|tsx|js)$/.test(entry.name)) {
      found.push(path.relative(root, full).split(path.sep).join('/'));
    }
  }
  return found;
}

describe('shard cost balance', () => {
  const weights = loadShardWeights();
  const files = listTestFiles(path.join(root, 'test')).sort();
  const weightKeys = Object.keys(weights).sort();

  it('weighs each test file Vitest runs, and no other path', () => {
    expect(weightKeys).toEqual(files);
  });

  it('rejects the file-count split from CI run 46096637160', () => {
    expect(hashShardCostRatio(files, weights, SHARD_COUNT)).toBeGreaterThan(MAX_RATIO);
  });

  it('keeps the cost-balanced shards within 1.15', () => {
    expect(shardCostRatio(files, weights, SHARD_COUNT)).toBeLessThanOrEqual(MAX_RATIO);
  });
});
