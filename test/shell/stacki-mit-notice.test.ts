import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { noticeProblems } from '../../scripts/check-stacki-notice.mjs'

const REPO = path.join(__dirname, '..', '..')
const PROPRIETARY_RELICENCE = '0f27e341e10014e9de80d6a8dbbb44a8bfab62dd'
const FIXTURE = path.join(__dirname, 'fixtures', 'license-0f27e34.txt')

function treeWithLicense(license: Buffer): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-notice-'))
  fs.writeFileSync(path.join(dir, 'LICENSE'), license)
  return dir
}

describe('Stacki MIT notice', () => {
  test('the working tree keeps the Stacki copyright and MIT permission text', () => {
    expect(noticeProblems(REPO).map((problem) => problem.code)).toEqual([])
  })

  test('the 11 November 2026 proprietary licence fails the notice check', () => {
    const license = fs.readFileSync(FIXTURE)
    const present = spawnSync('git', ['cat-file', '-e', `${PROPRIETARY_RELICENCE}^{commit}`], { cwd: REPO })
    if (present.status === 0) {
      const live = execFileSync('git', ['show', `${PROPRIETARY_RELICENCE}:LICENSE`], { cwd: REPO })
      expect(license.equals(live)).toBe(true)
    }
    const dir = treeWithLicense(license)
    try {
      const codes = noticeProblems(dir).map((problem) => problem.code)
      expect(codes).toContain('missing-notice-file')
      expect(codes).toContain('license-missing-copyright')
      expect(codes).toContain('license-missing-pointer')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
