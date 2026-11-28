import { relative } from 'node:path';
import { BaseSequencer } from 'vitest/node';
import { assignShards, loadShardWeights } from './shard-balance.mjs';

const weights = loadShardWeights();

function repoPath(root, moduleId) {
  return relative(root, moduleId).split('\\').join('/');
}

export default class ShardBalanceSequencer extends BaseSequencer {
  async shard(files) {
    const { index, count } = this.ctx.config.shard;
    const root = this.ctx.config.root;
    const paths = files.map((file) => repoPath(root, file.moduleId));
    const keep = new Set(assignShards(paths, weights, count)[index - 1]);
    return files.filter((file) => keep.has(repoPath(root, file.moduleId)));
  }
}
