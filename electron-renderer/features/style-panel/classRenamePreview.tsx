import { confirmDialog } from '../../primitives/ui/ConfirmDialog.tsx'
import { ipc } from '../../platform/ipc'
import { BLOCKED_REASON_TEXT, type ClassRenamePreview } from '../../../shared/classRename.ts'

export type ClassRenameDeps = {
  flushSave: () => Promise<void>
  renameClass: (from: string, to: string) => Promise<boolean>
  showToast: (msg: string, kind?: string) => void
}

export function ClassRenamePreviewBody({ preview }: { preview: ClassRenamePreview }) {
  return (
    <div className="class-rename-preview">
      <h3>Will rewrite ({preview.rewrites.length})</h3>
      <ul>
        {preview.rewrites.map((site) => (
          <li key={`${site.file}:${site.line}`}>
            <code>{site.file}:{site.line}</code> <span>{site.excerpt}</span>
          </li>
        ))}
      </ul>
      {preview.blocked.length ? (
        <>
          <h3>Can't rewrite ({preview.blocked.length})</h3>
          <ul>
            {preview.blocked.map((site) => (
              <li key={`${site.file}:${site.line}:${site.reason}`}>
                <code>{site.file}:{site.line}</code> {BLOCKED_REASON_TEXT[site.reason]} <span>{site.excerpt}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}

export async function renameClassWithPreview(deps: ClassRenameDeps, from: string, to: string): Promise<boolean> {
  await deps.flushSave()
  const result = await ipc.css.previewClassRename({ from, to })
  if (!result.ok) {
    deps.showToast(result.error.message, 'error')
    return false
  }
  if (!result.value.ok) {
    deps.showToast(result.value.error, 'error')
    return false
  }
  const answer = await confirmDialog({
    title: `Rename .${from} to .${to}`,
    body: <ClassRenamePreviewBody preview={result.value.preview} />,
    confirmLabel: 'Rename',
  })
  return answer === true && deps.renameClass(from, to)
}
