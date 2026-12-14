import type { Override } from './lib/overridden-by'

export function OverrideNote({ override, onSelect }: { override: Override | null; onSelect: (selector: string) => void }) {
  if (!override) return null
  return (
    <div className="embed-editor_override-note">
      <span>{override.byElement ? override.label : 'Overridden by'}</span>
      <button type="button" className="embed-editor_override-note-sel" title="Select this selector" onClick={() => onSelect(override.jumpTo)}>{override.jumpTo}</button>
    </div>
  )
}
