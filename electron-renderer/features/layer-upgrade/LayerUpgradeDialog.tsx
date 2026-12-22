import { layerUpgradeItemLabel } from './itemLabel.ts';
import type { LayerUpgradeItem } from '../../../shared/layerUpgrade.ts';

export type LayerUpgradeDialogProps = {
  items: readonly LayerUpgradeItem[];
  ticked: ReadonlySet<string>;
  busy: boolean;
  onToggle: (id: string) => void;
  onApply: () => void;
  onCancel: () => void;
};

function group(
  items: readonly LayerUpgradeItem[],
  kind: LayerUpgradeItem['kind'],
): LayerUpgradeItem[] {
  return items.filter((item) => item.kind === kind);
}

function Rows({
  heading,
  items,
  ticked,
  onToggle,
}: {
  heading: string;
  items: readonly LayerUpgradeItem[];
  ticked: ReadonlySet<string>;
  onToggle: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="layer-upgrade-group">
      <h3>{heading}</h3>
      {items.map((item) => {
        const label = layerUpgradeItemLabel(item);
        return (
          <label key={item.id} className="layer-upgrade-row">
            <input
              type="checkbox"
              checked={ticked.has(item.id)}
              onChange={() => onToggle(item.id)}
            />
            <span>{label}</span>
          </label>
        );
      })}
    </div>
  );
}

export function LayerUpgradeDialog({
  items,
  ticked,
  busy,
  onToggle,
  onApply,
  onCancel,
}: LayerUpgradeDialogProps) {
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal layer-upgrade-dialog" role="dialog" aria-modal="true" aria-labelledby="layer-upgrade-title">
        <div id="layer-upgrade-title" className="modal-header">
          Upgrade styles to layers
        </div>
        <div className="modal-body">
          {items.length === 0 ? (
            <p className="layer-upgrade-empty">No stylesheets, style blocks, or third-party CSS were found.</p>
          ) : (
            <div className="layer-upgrade-list">
              <Rows heading="Stylesheets" items={group(items, 'stylesheet')} ticked={ticked} onToggle={onToggle} />
              <Rows heading="Style blocks" items={group(items, 'style-block')} ticked={ticked} onToggle={onToggle} />
              <Rows heading="Third-party CSS" items={group(items, 'third-party')} ticked={ticked} onToggle={onToggle} />
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={onApply} disabled={busy}>
            Apply upgrade
          </button>
        </div>
      </div>
    </div>
  );
}
