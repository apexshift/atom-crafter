import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useFocusOnMount } from '../../framework'
import { PencilIcon } from '../../primitives/icons/index.ts'
import { classNameMessage, classNameProblem } from '../../../shared/classRename.ts'
import { useHostReader } from './styleStoreReader'
import { useHostClassList } from './useHostClassList.ts'

type Rename = (from: string, to: string) => Promise<boolean>

const CLASS_ONLY = /^\.(-?[_a-zA-Z][\w-]*)$/

export function renamableClass(selector: string): string | null {
  return CLASS_ONLY.exec(selector)?.[1] ?? null
}

export function ClassRename({ name, busy, onRenamed, children }: {
  name: string
  busy: boolean
  onRenamed: (to: string) => void
  children: ReactNode
}) {
  const [editing, setEditing] = useState(false)
  const rename = useHostReader().getState().renameClass
  if (!rename) return <>{children}</>
  if (editing) return <RenameField name={name} rename={rename} onClose={() => setEditing(false)} onRenamed={onRenamed} />
  return (
    <span className="embed-editor_selector-rename">
      {children}
      <button
        type="button"
        className="embed-editor_selector-rename-button"
        aria-label={`Rename .${name}`}
        title={`Rename .${name}`}
        disabled={busy}
        onClick={() => setEditing(true)}
      >
        <PencilIcon size={12} />
      </button>
    </span>
  )
}

function RenameField({ name, rename, onClose, onRenamed }: {
  name: string
  rename: Rename
  onClose: () => void
  onRenamed: (to: string) => void
}) {
  const [draft, setDraft] = useState(name)
  const [pending, setPending] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const messageId = useId()
  const projectClasses = useHostClassList('projectClasses')
  const markupClasses = useHostClassList('markupClasses')
  const taken = useMemo(() => new Set([...projectClasses, ...markupClasses]), [projectClasses, markupClasses])
  useFocusOnMount(inputRef, { select: true })

  const next = draft.trim().replace(/^\./, '')
  const problem = classNameProblem(next, name, taken)
  const message = problem && problem !== 'unchanged' ? classNameMessage(problem, next) : null

  const submit = async () => {
    if (problem === 'unchanged') return onClose()
    if (problem || pending) return
    setPending(true)
    if (await rename(name, next)) {
      onClose()
      onRenamed(next)
      return
    }
    setPending(false)
    inputRef.current?.focus()
  }

  return (
    <span className="embed-editor_selector-rename">
      <input
        ref={inputRef}
        className="u-input embed-editor_selector-rename-input"
        aria-label={`New name for .${name}`}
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
