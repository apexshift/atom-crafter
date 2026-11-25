// consumer: style-panel selector presets — pseudo-state shortcut buttons
// rendered below the selector chip row. Pure renderer, no hooks.

export const STATE_PRESETS = [
  { suffix: ':hover',  label: ':hover'  },
  { suffix: ':focus',  label: ':focus'  },
  { suffix: ':active', label: ':active' },
] as const

export const PSEUDO_PRESETS = [
  { suffix: '::before', label: '::before' },
  { suffix: '::after',  label: '::after'  },
] as const

export type PresetState = 'normal' | 'has-chip' | 'active'

export interface SelectorPresetItem {
  label: string
  suffix: string
  state: PresetState
}

export interface SelectorPresetsProps {
  items: SelectorPresetItem[]
  onPreset: (suffix: string) => void
}

export function SelectorPresets({ items, onPreset }: SelectorPresetsProps) {
  return (
    <div className="embed-editor_selector-presets">
      {items.map((item) => (
        <button
          key={item.suffix}
          type="button"
          className={`embed-editor_selector-preset ${item.state === 'active' ? 'is-active' : ''} ${item.state === 'has-chip' ? 'is-has-chip' : ''}`}
          onClick={() => onPreset(item.suffix)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
