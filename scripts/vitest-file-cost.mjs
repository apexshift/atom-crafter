import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function fileCost(diagnostic) {
  return Math.round(
    (diagnostic.duration || 0) +
      (diagnostic.environmentSetupDuration || 0) +
      (diagnostic.prepareDuration || 0) +
      (diagnostic.collectDuration || 0) +
      (diagnostic.setupDuration || 0),
  );
}

export default class VitestFileCostReporter {
  onTestRunEnd(testModules) {
    const files = {};
    for (const mod of testModules) {
      const diagnostic = mod.diagnostic() ?? {};
      const filePath = relative(root, mod.moduleId).split('\\').join('/');
      files[filePath] = fileCost(diagnostic);
    }
    const payload = JSON.stringify({ files });
    if (process.env.SHARD_WEIGHTS_OUT) writeFileSync(process.env.SHARD_WEIGHTS_OUT, `${payload}\n`);
    console.log(payload);
  }
}
