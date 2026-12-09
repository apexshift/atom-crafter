// #802 — grep gate: no in-scope webflow / stacki / moden product residue.
// Allowlist: legacy prefs key string literals only (moden.* migrate on read).

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { walkFiles } from '../walkFiles.js'

const ROOT = path.join(__dirname, '..', '..')
const RESIDUE = /\b([Ww]ebflow|moden|Moden|[Ss]tacki)\b|the designer|parity competitor|the the host/
/** Legacy storage keys kept for one-shot prefs migrate (#799). */
const LEGACY_KEY = /['"`]moden\.(?:toolOrder|lastTool|embedEditor\.source|session)['"`]/
const LEGACY_COMMENT = /legacy (?:moden\.\*|prefs key|key)|moden\.\* → atomcrafter|#799/

const ROOTS = ['electron-renderer', 'electron-main']
const ROOT_DOCS = ['CONTEXT.md', 'GLOSSARY.md']

function productFiles(): Array<{ rel: string; lines: string[] }> {
  const out: Array<{ rel: string; lines: string[] }> = []
  for (const dir of ROOTS) {
    const abs = path.join(ROOT, dir)
    if (!fs.existsSync(abs)) continue
    for (const file of walkFiles(abs, (name) => /\.(?:ts|tsx|js|jsx|css|md|d\.ts)$/.test(name))) {
      const rel = path.relative(ROOT, file)
      out.push({ rel, lines: fs.readFileSync(file, 'utf8').split(/\r?\n/) })
    }
  }
  for (const rel of ROOT_DOCS) {
    const abs = path.join(ROOT, rel)
    if (!fs.existsSync(abs)) continue
    out.push({ rel, lines: fs.readFileSync(abs, 'utf8').split(/\r?\n/) })
  }
  return out
}

describe('product identity residue (#802)', () => {
  test('product + glossary surfaces have no in-scope webflow / stacki / moden references', () => {
    const hits: string[] = []
    for (const { rel, lines } of productFiles()) {
      lines.forEach((line, i) => {
        if (!RESIDUE.test(line)) return
        if (LEGACY_KEY.test(line)) return
        if (LEGACY_COMMENT.test(line) && /\bmoden\b/.test(line) && !/\b([Ww]ebflow|[Ss]tacki)\b/.test(line)) return
        hits.push(`${rel}:${i + 1}:${line.trim()}`)
      })
    }
    expect(hits, hits.slice(0, 40).join('\n')).toEqual([])
  })
})
