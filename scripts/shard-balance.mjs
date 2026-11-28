import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const weightsPath = join(dirname(fileURLToPath(import.meta.url)), 'shard-weights.json');

export function loadShardWeights() {
  return JSON.parse(readFileSync(weightsPath, 'utf8'));
}

export function assignShards(paths, weights, count) {
  const sorted = [...paths].sort((a, b) => {
    const byWeight = (weights[b] ?? 0) - (weights[a] ?? 0);
    if (byWeight !== 0) return byWeight;
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });
  const bins = Array.from({ length: count }, () => []);
  const load = Array(count).fill(0);
  for (const filePath of sorted) {
    let lightest = 0;
    for (let bin = 1; bin < count; bin++) {
      const lighter = load[bin] < load[lightest];
      const tiedEarlier = load[bin] === load[lightest] && bin < lightest;
      if (lighter || tiedEarlier) lightest = bin;
    }
    bins[lightest].push(filePath);
    load[lightest] += weights[filePath] ?? 0;
  }
  return bins;
}

function costRatio(sums) {
  const min = Math.min(...sums);
  if (min <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(...sums) / min;
}

export function shardCostRatio(paths, weights, count) {
  const sums = assignShards(paths, weights, count).map((bin) =>
    bin.reduce((total, filePath) => total + (weights[filePath] ?? 0), 0),
  );
  return costRatio(sums);
}

function hashShardRange(filesCount, index, count) {
  const baseShardSize = Math.floor(filesCount / count);
  const remainder = filesCount % count;
  if (remainder >= index) {
    const shardSize = baseShardSize + 1;
    return [shardSize * (index - 1), shardSize * index];
  }
  const shardStart = remainder * (baseShardSize + 1) + (index - remainder - 1) * baseShardSize;
  return [shardStart, shardStart + baseShardSize];
}

export function hashShardCostRatio(paths, weights, count) {
  const hashed = paths.map((filePath) => ({
    filePath,
    hash: createHash('sha1').update(`/${filePath}`).digest('hex'),
  }));
  hashed.sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
  const sums = [];
  for (let index = 1; index <= count; index++) {
    const [start, end] = hashShardRange(hashed.length, index, count);
    let sum = 0;
    for (const item of hashed.slice(start, end)) sum += weights[item.filePath] ?? 0;
    sums.push(sum);
  }
  return costRatio(sums);
}
