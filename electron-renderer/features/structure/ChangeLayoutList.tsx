import type { LayoutMenuChoice } from './layoutMenu.ts';

export default function ChangeLayoutList({
  layouts,
  current,
  onPick,
}: {
  layouts: readonly LayoutMenuChoice[];
  current: string;
  onPick: (name: string) => void;
}) {
  return (
    <div className="ctx-tag-list">
      {layouts.map((layout) => {
        const selected = layout.name === current;
        return (
          <button
            key={layout.name}
            type="button"
            role="menuitemradio"
            className={`ctx-menu-item${selected ? ' is-current' : ''}`}
            aria-checked={selected}
            onClick={() => onPick(layout.name)}
          >
            <span>{layout.name}</span>
            {selected ? <span className="ctx-shortcut" aria-hidden="true">✓</span> : null}
          </button>
        );
      })}
    </div>
  );
}
