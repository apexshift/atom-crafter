// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import postcss from 'postcss'
import { describe, expect, test, vi } from 'vitest'
import { rebuildRules, type StyleDoc } from '../../electron-renderer/features/style-panel/lib/embed-sources'
import { useRuleEdits, type RuleEdits } from '../../electron-renderer/features/style-panel/useRuleEdits'
import { useSaveState } from '../../electron-renderer/features/style-panel/useSaveState'
import { useEditTarget } from '../../electron-renderer/features/style-panel/useEditTarget'
import { fakeHostReader } from '../helpers/fakeHostReader'

vi.mock('../../electron-renderer/features/style-panel/lib/embed-sources', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../electron-renderer/features/style-panel/lib/embed-sources')>()),
  writeStyleDoc: vi.fn(async () => ({ ok: true })),
}))

const CSS = '/* atomcrafter:model */\n\n.verify {\n  background-color: #ff0;\n}\n\n/* /atomcrafter:model */\n'

function styleDoc(css: string): StyleDoc {
  return {
    source: {
      key: 'verify.css',
      label: 'verify.css',
      classNames: [],
      fromComponent: false,
      componentName: null,
      order: 0,
      element: null,
      origin: { kind: 'file', path: 'src/styles/verify.css' },
    },
    code: css,
    segments: [],
    regions: [{ start: 0, end: css.length, css, root: postcss.parse(css) }],
  }
}

function mountRuleEdits(doc: StyleDoc): RuleEdits {
  let edits: RuleEdits | undefined
  const scan = {
    docByKey: new Map([[doc.source.key, doc]]),
    refreshDerived: async () => {},
    inComponentRef: { current: false },
    pageInstancesRef: { current: [] },
  }
  function Harness() {
    edits = useRuleEdits({ reader: fakeHostReader(), save: useSaveState(), scan, target: useEditTarget() })
    return null
  }
  act(() => { createRoot(document.createElement('div')).render(React.createElement(Harness)) })
  if (!edits) throw new Error('useRuleEdits did not render')
  return edits
}

describe('edits on a rule the panel is still holding', () => {
  test('a second commit before the panel re-reads still reaches the stylesheet', async () => {
    const doc = styleDoc(CSS)
    const edits = mountRuleEdits(doc)
    const held = rebuildRules([doc]).find((rule) => rule.selectorText === '.verify')
    if (!held) throw new Error('no .verify rule')

    await act(async () => {
      edits.onSetProp(held, 'background-color', '#ff0', false)
      edits.onSetProp(held, 'background-image', 'url()', false)
    })

    const written = doc.regions[0]?.root?.toString() ?? ''
    expect(written).toContain('background-color: #ff0')
    expect(written).toContain('background-image: url()')
  })

  test('a clear after a commit on the same held rule removes the property', async () => {
    const doc = styleDoc(CSS)
    const edits = mountRuleEdits(doc)
    const held = rebuildRules([doc]).find((rule) => rule.selectorText === '.verify')
    if (!held) throw new Error('no .verify rule')

    await act(async () => {
      edits.onSetProp(held, 'background-image', 'url()', false)
      edits.onClearProp(held, 'background-color')
    })

    const written = doc.regions[0]?.root?.toString() ?? ''
    expect(written).toContain('background-image: url()')
    expect(written).not.toContain('background-color')
  })
})
