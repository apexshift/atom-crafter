// #797 — dead native write path retired; Style surface user-facing copy only.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { nativeStylingAvailable } from '../../electron-renderer/features/style-panel/lib/embed-sources'
import { routeCreateWrite, routeCommitWrite } from '../../electron-renderer/features/style-panel/lib/style-write'
import { bp } from '../helpers/breakpoints'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

describe('nativeStylingAvailable forever-false (#797)', () => {
  test('production host never enables a second styling system', () => {
    expect(nativeStylingAvailable()).toBe(false)
    const src = read('electron-renderer/features/style-panel/lib/embed-sources.ts')
    expect(src).toMatch(/nativeStylingAvailable[\s\S]*?return false/)
    expect(src).toMatch(/#797|Style surface|only CSS/)
  })
})

describe('useStyleWrites — CSS Style surface only (#797)', () => {
  test('dead native write APIs are not called from the write router', () => {
    const src = read('electron-renderer/features/style-panel/useStyleWrites.ts')
    expect(src).not.toContain('applyNativePropertyAt')
    expect(src).not.toContain('applyNativeToNewBaseClass')
    expect(src).not.toContain('removeNativePropertyAt')
    expect(src).not.toContain('nativeLiveSet')
    expect(src).not.toContain('nativeSetOrFallback')
    expect(src).not.toContain('nativeCreateAndSet')
    // Ordinary writes still go through the Style surface / model path.
    expect(src).toContain('writeEmbedProp')
    expect(src).toContain('routeCreateWrite')
  })

  test('user-facing status strings avoid Webflow / HTML-embed product voice', () => {
    const src = read('electron-renderer/features/style-panel/useStyleWrites.ts')
    expect(src).not.toMatch(/Saved to Webflow/)
    expect(src).not.toMatch(/Creating Webflow/)
    expect(src).not.toMatch(/HTML embed/)
    expect(src).not.toMatch(/add a class in Webflow/)
    expect(src).toMatch(/Style surface|stylesheet|style block/)
  })
})

describe('Styles Panel chrome copy (#797)', () => {
  test('visible empty/status/aria strings prefer Style surface vocabulary', () => {
    const files = [
      'electron-renderer/features/style-panel/EmbedEditor.tsx',
      'electron-renderer/features/style-panel/StyleCard.tsx',
      'electron-renderer/features/style-panel/useRuleEdits.ts',
      'electron-renderer/features/style-panel/useEmbedScan.ts',
    ]
    for (const file of files) {
      const src = read(file)
      expect(src, file).not.toMatch(/Saved to Webflow/)
      expect(src, file).not.toMatch(/Open this inside the Designer/)
      expect(src, file).not.toMatch(/No HTML embeds with <style>/)
      expect(src, file).not.toMatch(/Webflow class or embed edits go to/)
    }
  })

  test('ordinary create/commit routing still targets the model for in-scope selectors', () => {
    expect(routeCreateWrite({
      selector: '.hero',
      breakpoint: bp('tablet'),
      typedNested: false,
    }).path).toBe('model')
    expect(routeCommitWrite({ modelEligible: true }).path).toBe('model')
  })
})
