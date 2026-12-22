import { useId, useRef, useState, type ReactNode } from 'react'
import { useFocusOnMount } from '../../framework'
import { isClassIdentifier } from '../../../shared/classRename.ts'
import { isElementClass } from '../../../shared/elementClass.ts'
import { useHostReader } from './styleStoreReader'

export function MoveToClass({ busy, children }: {
  busy: boolean
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const move = useHostReader().getState().moveToClass
  const selectedId = useHostReader().getState().selectedId
  if (!move || !selectedId) return <>{children}</>
  if (editing) {
    return (
      <MoveField
        move={(name) => move(selectedId, name)}
        onClose={() => setEditing(false)}
      />
    )
  }
  return (
    <span className="embed-editor_selector-rename">
      {children}
      <button
        type="button"
        className="embed-editor_selector-move-button"
        aria-label="Move to a class…"
        title="Move to a class…"
        disabled={busy}
        onClick={() => setEditing(true)}
      >
        Move to a class…
      </button>
    </span>
  )
}

function moveNameProblem(name: string): 'invalid' | 'element' | null {
  if (!isClassIdentifier(name)) return 'invalid'
  if (isElementClass(name)) return 'element'
  return null
}

function moveNameMessage(problem: 'invalid' | 'element'): string {
  if (problem === 'element') return 'Choose a shared class, not an element class.'
  return 'A class name starts with a letter or an underscore, after at most one hyphen, and holds only letters, digits, hyphens and underscores.'
}

function MoveField({ move, onClose }: {
  move: (className: string) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const messageId = useId()
  useFocusOnMount(inputRef)

  const next = draft.trim().replace(/^\./, '')
  const problem = next ? moveNameProblem(next) : null
  const message = problem ? moveNameMessage(problem) : null

  const submit = async () => {
    if (!next || problem || pending) return
    setPending(true)
    await move(next)
    onClose()
  }

  return (
    <span className="embed-editor_selector-rename">
      <input
        ref={inputRef}
        className="u-input embed-editor_selector-rename-input"
        aria-label="Class to move styles to"
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        value={draft}
        readOnly={pending}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => { if (!pending) onClose() }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void submit()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            onClose()
          }
        }}
      />
      {message ? <span id={messageId} role="alert" className="embed-editor_selector-rename-problem">{message}</span> : null}
    </span>
  )
}
