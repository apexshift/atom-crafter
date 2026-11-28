import { execFileSync } from 'node:child_process'

const stackiDir = process.argv[2]
if (!stackiDir) {
  process.stderr.write('usage: node scripts/provenance-stacki.mjs <stacki-git-dir>\n')
  process.exit(2)
}

const atomDir = process.cwd()
const SOURCE = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css']

function git(repo, args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function logLines(repo) {
  return git(repo, ['log', '--all', '--format=%T%x09%H%x09%ad%x09%an%x09%ae%x09%s', '--date=iso-strict']).split('\n').filter(Boolean).map((line) => {
    const [tree, sha, date, name, email, subject] = line.split('\t')
    return { tree, sha, date, name, email, subject }
  })
}

function sourceBlobs(repo, rev) {
  const out = new Map()
  for (const line of git(repo, ['ls-tree', '-r', rev]).split('\n')) {
    if (!line) continue
    const [meta, path] = [line.slice(0, line.indexOf('\t')), line.slice(line.indexOf('\t') + 1)]
    const sha = meta.split(/\s+/)[2]
    if (SOURCE.some((ext) => path.endsWith(ext)) && !path.startsWith('dist/')) out.set(path, sha)
  }
  return out
}

function longLines(text) {
  const lines = new Set()
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.length < 40) continue
    if (line.startsWith('import ') || line.startsWith('export ') || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) continue
    lines.add(line)
  }
  return lines
}

function show(repo, rev, path) {
  return git(repo, ['show', `${rev}:${path}`])
}

const stackiByTree = new Map()
for (const commit of logLines(stackiDir)) {
  if (!stackiByTree.has(commit.tree)) stackiByTree.set(commit.tree, commit)
}

const atomCommits = git(atomDir, ['log', '--reverse', '--first-parent', '--format=%T%x09%H%x09%ad%x09%an%x09%ae%x09%s', '--date=iso-strict'])
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [tree, sha, date, name, email, subject] = line.split('\t')
    return { tree, sha, date, name, email, subject }
  })

const shared = []
let firstDiverge = null
for (const commit of atomCommits) {
  const match = stackiByTree.get(commit.tree)
  if (match) shared.push({ atom: commit, stacki: match })
  else if (!firstDiverge && shared.length > 0) firstDiverge = commit
}

if (shared.length === 0) {
  process.stderr.write('no shared tree\n')
  process.exit(1)
}

const fork = shared[shared.length - 1]
const root = shared[0]
const rewritten = shared.filter((pair) => pair.atom.email !== pair.stacki.email).length
const head = sourceBlobs(atomDir, 'HEAD')
const base = sourceBlobs(atomDir, fork.atom.sha)
const stackiHead = new Set(sourceBlobs(stackiDir, 'HEAD').values())
const baseBlobs = new Set(base.values())
let copiedAfterFork = 0
for (const sha of head.values()) {
  if (stackiHead.has(sha) && !baseBlobs.has(sha)) copiedAfterFork += 1
}
const renames = new Map()
for (const line of git(atomDir, ['diff', '--name-status', '-M50%', fork.atom.sha, 'HEAD']).split('\n')) {
  const parts = line.split('\t')
  if (parts[0]?.startsWith('R') && parts.length === 3) renames.set(parts[2], parts[1])
}

let identical = 0
const ratios = []
let keptLines = 0
let baseLines = 0
for (const [path, sha] of head) {
  if (base.get(path) === sha) {
    identical += 1
    continue
  }
  const source = base.has(path) ? path : renames.get(path)
  if (!source || !base.has(source)) continue
  const before = longLines(show(atomDir, fork.atom.sha, source))
  const after = longLines(show(atomDir, 'HEAD', path))
  if (before.size === 0) continue
  const kept = [...before].filter((line) => after.has(line)).length
  ratios.push(kept / before.size)
  keptLines += kept
  baseLines += before.size
}
ratios.sort((a, b) => a - b)
const median = ratios.length === 0 ? 0 : ratios[Math.floor(ratios.length / 2)]
const atLeast80 = ratios.filter((ratio) => ratio >= 0.8).length
const atMost10 = ratios.filter((ratio) => ratio <= 0.1).length

const report = {
  sharedFirstParent: shared.length,
  authorEmailRewritten: rewritten,
  root: { atom: root.atom.sha, stacki: root.stacki.sha, tree: root.atom.tree, atomAuthor: `${root.atom.name} <${root.atom.email}>`, stackiAuthor: `${root.stacki.name} <${root.stacki.email}>`, date: root.atom.date },
  lastShared: { atom: fork.atom.sha, stacki: fork.stacki.sha, subject: fork.atom.subject, date: fork.atom.date },
  firstDiverge: firstDiverge ? { sha: firstDiverge.sha, subject: firstDiverge.subject, date: firstDiverge.date } : null,
  byteIdenticalSourceFiles: identical,
  comparedFiles: ratios.length,
  medianLongLineRetention: Number(median.toFixed(3)),
  filesAtLeast80: atLeast80,
  filesAtMost10: atMost10,
  longLinesKept: keptLines,
  longLinesInBase: baseLines,
  lineWeightedRetention: baseLines === 0 ? 0 : Number((keptLines / baseLines).toFixed(3)),
  headBlobsMatchingLaterStackiOnly: copiedAfterFork,
}
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
