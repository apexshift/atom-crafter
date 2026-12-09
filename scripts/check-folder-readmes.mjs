import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const SKIP = new Set(['node_modules', 'dist', 'out', 'coverage'])
const MENTION_CAP = 15

const ROOTS = [
  { root: 'electron-main', includeRoot: false },
  { root: 'engine', includeRoot: true },
  { root: 'frame', includeRoot: true },
  { root: 'shared', includeRoot: false },
  { root: 'test', includeRoot: false },
  { root: 'resources', includeRoot: true },
]

const LINK = /\[[^\]]*\]\(([^)\s]+)\)/g

export function folderReadmeProblems(repoRoot) {
  const problems = []
  for (const spec of ROOTS) {
    const abs = path.join(repoRoot, spec.root)
    if (!existsSync(abs)) {
      problems.push({ code: 'missing-root', path: spec.root })
      continue
    }
    walk(repoRoot, abs, spec.includeRoot, problems)
  }
  return problems
}

function walk(repoRoot, dir, include, problems) {
  const childDirs = []
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) {
      if (SKIP.has(entry.name)) continue
      childDirs.push(entry.name)
      continue
    }
    if (entry.isFile()) files.push(entry.name)
  }
  if (include) checkDir(repoRoot, dir, files, childDirs, problems)
  for (const name of childDirs) walk(repoRoot, path.join(dir, name), true, problems)
}

function checkDir(repoRoot, dir, files, childDirs, problems) {
  const rel = path.relative(repoRoot, dir)
  const readmePath = path.join(dir, 'README.md')
  const relReadme = path.join(rel, 'README.md')
  if (!existsSync(readmePath)) {
    problems.push({ code: 'missing-readme', path: rel })
    return
  }
  const text = readFileSync(readmePath, 'utf8')
  const heading = text.split('\n').find((line) => line.trim() !== '')
  if (!heading || !heading.startsWith('# ')) {
    problems.push({ code: 'missing-h1', path: relReadme })
  }
  const others = files.filter((name) => name !== 'README.md')
  if (others.length <= MENTION_CAP) {
    for (const name of others) {
      if (!text.includes(name)) {
        problems.push({ code: 'file-not-mentioned', path: relReadme, detail: name })
      }
    }
  }
  for (const name of childDirs) {
    if (!text.includes(name)) {
      problems.push({ code: 'subdir-not-mentioned', path: relReadme, detail: name })
    }
  }
  for (const match of text.matchAll(LINK)) {
    const link = match[1]
    if (/^(https?:|mailto:|#)/.test(link)) continue
    const target = link.split('#')[0]
    if (target === '') continue
    if (!existsSync(path.resolve(dir, target))) {
      problems.push({ code: 'broken-link', path: relReadme, detail: link })
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd()
  const problems = folderReadmeProblems(rootDir)
  for (const problem of problems) {
    const detail = problem.detail ? `\t${problem.detail}` : ''
    process.stdout.write(`${problem.code}\t${problem.path}${detail}\n`)
  }
  process.exit(problems.length === 0 ? 0 : 1)
}
