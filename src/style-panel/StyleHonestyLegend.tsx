// consumer: style-panel honesty legend — blue / orange / magenta signals (#800).
import { HelpCircleIcon } from '../icons/index.ts'

const ENTRIES = [
  {
    key: 'blue',
    swatchClass: 'is-blue',
    label: 'Blue',
    desc: 'The picked selector sets this property at the editing breakpoint.',
  },
  {
    key: 'orange',
    swatchClass: 'is-orange',
    label: 'Orange',
    desc: 'Shown from another selector, or inherited from a wider breakpoint / Base. Click the label for provenance.',
  },
  {
    key: 'magenta',
    swatchClass: 'is-magenta',
    label: 'Magenta',
    desc: 'Canvas or property-row dots: that breakpoint (or this property) has authored values that would render differently from here (paused tiers omitted).',
  },
] as const

export function StyleHonestyLegend({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <div className="embed-editor_honesty">
      <button
        type="button"
        className={`embed-editor_honesty-toggle${open ? ' is-on' : ''}`}
        aria-label="Style signal legend"
        title="Style signal legend"
        aria-pressed={open}
        aria-expanded={open}
        onClick={onToggle}
      >
        <HelpCircleIcon size={12} />
      </button>
      {open ? (
        <section className="embed-editor_honesty-legend" aria-labelledby="embed-editor-honesty-title">
          <header className="embed-editor_honesty-head">
            <h3 id="embed-editor-honesty-title" className="embed-editor_honesty-title">
              Style signals
            </h3>
          </header>
          <ul className="embed-editor_honesty-body">
            {ENTRIES.map((entry) => (
              <li key={entry.key} className="embed-editor_honesty-row">
                <span className={`embed-editor_honesty-swatch ${entry.swatchClass}`} aria-hidden="true" />
                <span className="embed-editor_honesty-label">{entry.label}</span>
                <span className="embed-editor_honesty-desc">{entry.desc}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
