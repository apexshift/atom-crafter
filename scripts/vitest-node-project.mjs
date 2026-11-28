#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const candidateRoots = [
  'test/electron',
  'test/shared',
  'test/ipc',
  'test/page',
  'test/schema',
  'test/wp',
  'test/content',
  'scripts',
];
const outFile = path.join(root, 'test/vitest-node-project.json');

function collectCandidates(repoRoot) {
  const files = [];
  for (const rel of candidateRoots) {
    const dir = path.join(repoRoot, rel);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { recursive: true })) {
      const name = String(entry);
      if (!name.endsWith('.test.ts')) continue;
      if (name.split(path.sep).includes('node_modules')) continue;
      files.push(path.join(dir, name));
    }
  }
  files.sort();
  return files;
}

function pragmaEnvironment(source) {
  return source.match(/@(?:vitest|jest)-environment\s+([\w-]+)\b/)?.[1] ?? null;
}

function verdict(fileResult) {
  if (!fileResult || fileResult.status !== 'passed') return 'dom';
  const assertions = fileResult.assertionResults ?? [];
  if (assertions.some((test) => test.status === 'failed')) return 'dom';
  return 'node';
}

function partition(candidates, report, repoRoot) {
  const byRel = new Map();
  for (const result of report.testResults ?? []) {
    const rel = path.relative(repoRoot, result.name).split(path.sep).join('/');
    byRel.set(rel, result);
  }
  const node = [];
  const dom = [];
  for (const abs of candidates) {
    const rel = path.relative(repoRoot, abs).split(path.sep).join('/');
    if (verdict(byRel.get(rel)) === 'node') node.push(rel);
    else dom.push(rel);
  }
  return { node, dom };
}

function selfTest() {
  const repo = '/repo';
  const report = {
    testResults: [
      {
        status: 'passed',
        assertionResults: [{ status: 'passed' }],
        name: '/repo/test/electron/project.test.ts',
      },
      {
        status: 'failed',
        assertionResults: [{ status: 'failed' }],
        name: '/repo/test/electron/vars-view.test.ts',
      },
      {
        status: 'passed',
        assertionResults: [{ status: 'failed' }],
        name: '/repo/test/page/page-model.test.ts',
      },
    ],
  };
  const candidates = [
    '/repo/test/electron/project.test.ts',
    '/repo/test/electron/vars-view.test.ts',
    '/repo/test/page/page-model.test.ts',
    '/repo/test/ipc/missing.test.ts',
  ];
  const { node, dom } = partition(candidates, report, repo);
  const errors = [];
  if (node.length !== 1 || node[0] !== 'test/electron/project.test.ts') {
    errors.push(`node list: ${node.join(', ')}`);
  }
  const expectedDom = [
    'test/electron/vars-view.test.ts',
    'test/page/page-model.test.ts',
    'test/ipc/missing.test.ts',
  ];
  if (dom.join('\n') !== expectedDom.join('\n')) errors.push(`dom list: ${dom.join(', ')}`);
  if (pragmaEnvironment('// @vitest-environment jsdom\n') !== 'jsdom') errors.push('jsdom pragma');
  if (pragmaEnvironment('// @vitest-environment node\n') !== 'node') errors.push('node pragma');
  if (pragmaEnvironment('it("no pragma")') !== null) errors.push('missing pragma');
  if (errors.length > 0) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log('self-test ok');
}

function classify(repoRoot) {
  const candidates = collectCandidates(repoRoot);
  const docblockOverridesNodeFlag = [];
  const runnable = [];
  for (const abs of candidates) {
    const env = pragmaEnvironment(readFileSync(abs, 'utf8'));
    if (env && env !== 'node') docblockOverridesNodeFlag.push(abs);
    else runnable.push(abs);
  }
  const reportPath = path.join(tmpdir(), `vitest-node-project-${process.pid}.json`);
  const vitestBin = path.join(repoRoot, 'node_modules/vitest/vitest.mjs');
  const args = [
    'run',
    '--environment',
    'node',
    '--reporter=json',
    `--outputFile=${reportPath}`,
    ...runnable,
  ];
  const child = spawnSync(process.execPath, [vitestBin, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (!existsSync(reportPath)) {
    console.error(child.stderr || child.stdout || 'vitest wrote no report');
    process.exit(1);
  }
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const split = partition(runnable, report, repoRoot);
  const dom = [
    ...split.dom,
    ...docblockOverridesNodeFlag.map((abs) => path.relative(repoRoot, abs).split(path.sep).join('/')),
  ].sort();
  writeFileSync(outFile, `${JSON.stringify(split.node, null, 2)}\n`);
  console.log(`candidates ${candidates.length}`);
  console.log(`node ${split.node.length}`);
  console.log(`dom ${dom.length}`);
  for (const file of dom) console.log(`dom ${file}`);
  if (child.error) {
    console.error(child.error);
    process.exit(1);
  }
}

const isSelfTest = process.argv.includes('--self-test');
if (isSelfTest) selfTest();
else classify(root);
