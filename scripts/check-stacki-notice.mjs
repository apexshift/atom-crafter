import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const COPYRIGHT = 'Copyright (c) 2026 Timothy Ricks'
const UPSTREAM = 'https://github.com/flowtricks/stacki'
const PERMISSION = 'Permission is hereby granted, free of charge'

export function noticeProblems(rootDir) {
  const problems = []
  const noticePath = path.join(rootDir, 'THIRD_PARTY_NOTICES.md')
  const licensePath = path.join(rootDir, 'LICENSE')

  if (!existsSync(noticePath)) {
    problems.push({ code: 'missing-notice-file', path: 'THIRD_PARTY_NOTICES.md' })
  } else {
    const notice = readFileSync(noticePath, 'utf8')
    if (!notice.includes(COPYRIGHT)) {
      problems.push({ code: 'missing-copyright', path: 'THIRD_PARTY_NOTICES.md' })
    }
    if (!notice.includes('MIT License')) {
      problems.push({ code: 'missing-mit-heading', path: 'THIRD_PARTY_NOTICES.md' })
    }
    if (!notice.includes(UPSTREAM)) {
      problems.push({ code: 'missing-upstream-url', path: 'THIRD_PARTY_NOTICES.md' })
    }
    if (!notice.includes(PERMISSION)) {
      problems.push({ code: 'missing-permission-text', path: 'THIRD_PARTY_NOTICES.md' })
    }
  }

  if (!existsSync(licensePath)) {
    problems.push({ code: 'missing-license-file', path: 'LICENSE' })
  } else {
    const license = readFileSync(licensePath, 'utf8')
    if (!license.includes('THIRD_PARTY_NOTICES.md')) {
      problems.push({ code: 'license-missing-pointer', path: 'LICENSE' })
    }
    if (!license.includes(COPYRIGHT)) {
      problems.push({ code: 'license-missing-copyright', path: 'LICENSE' })
    }
  }

  return problems
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd()
  const problems = noticeProblems(rootDir)
  for (const problem of problems) {
    process.stdout.write(`${problem.code}\t${problem.path}\n`)
  }
  process.exit(problems.length === 0 ? 0 : 1)
}
