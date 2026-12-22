import { useDomListener } from '../../framework/index.ts';
import { layerUpgradeItemLabel } from './itemLabel.ts';
import type { LayerUpgradeItem } from '../../../shared/layerUpgrade.ts';
import type { PreviewChange, PreviewFace, PreviewView } from '../../../shared/layerPreview.ts';

export type LayerUpgradePage = { name: string; path: string; route: string };

export type LayerUpgradeDialogProps = {
  items: readonly LayerUpgradeItem[];
  ticked: ReadonlySet<string>;
  busy: boolean;
  pages: readonly LayerUpgradePage[];
  currentPagePath: string | null;
  preview: PreviewView;
  onToggle: (id: string) => void;
  onFace: (face: PreviewFace) => void;
  onSelectPage: (page: LayerUpgradePage) => void;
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

function prettyPage(page: LayerUpgradePage): string {
  return page.name.replace(/\.(astro|mdx?)$/i, '');
}

function Changes({ preview }: { preview: PreviewView }) {
  switch (preview.status) {
    case 'off':
      return null;
    case 'comparing':
      return <p>Comparing styles on this page…</p>;
    case 'failed':
      return <p role="alert">{preview.message}</p>;
    case 'ready':
      if (preview.changes.length === 0) {
        return <p>No computed styles changed on this page.</p>;
      }
      return (
        <ul className="layer-upgrade-change-list">
          {preview.changes.map((change: PreviewChange) => (
            <li key={change.path}>
              <span className="layer-upgrade-change-tag">{change.tag}</span>
              {change.properties.join(', ')}
            </li>
          ))}
        </ul>
      );
    default: {
      const _exhaustive: never = preview;
      return _exhaustive;
    }
  }
}

export function LayerUpgradeDialog({
  items,
  ticked,
  busy,
  pages,
  currentPagePath,
  preview,
  onToggle,
  onFace,
  onSelectPage,
  onApply,
  onCancel,
}: LayerUpgradeDialogProps) {
  const face: PreviewFace = preview.status === 'off' ? 'after' : preview.face;
  const faceLocked = preview.status !== 'ready';

  // widget-local: Escape closes the layer-upgrade preview and restores the canvas.
  useDomListener(
    () => document,
    'keydown',
    (e) => {
      if (!(e instanceof KeyboardEvent) || e.key !== 'Escape' || busy) return;
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    },
    { capture: true },
  );

  return (
    <div className="modal layer-upgrade-dialog layer-upgrade-dock" role="dialog" aria-modal="true" aria-labelledby="layer-upgrade-title">
      <div id="layer-upgrade-title" className="modal-header">
        Upgrade styles to layers
      </div>
      <div className="modal-body">
        <div className="layer-upgrade-face" role="group" aria-label="Preview">
          <button
            type="button"
            aria-pressed={face === 'before'}
            disabled={faceLocked}
            onClick={() => onFace('before')}
          >
            Before
          </button>
          <button
            type="button"
            aria-pressed={face === 'after'}
            disabled={faceLocked}
            onClick={() => onFace('after')}
          >
            After
          </button>
        </div>
        {pages.length > 0 ? (
          <label className="layer-upgrade-page">
            Page
            <select
              aria-label="Preview page"
              value={currentPagePath ?? ''}
              onChange={(event) => {
                const next = pages.find((page) => page.path === event.target.value);
                if (next) onSelectPage(next);
              }}
            >
              {pages.map((page) => (
                <option key={page.path} value={page.path}>
                  {prettyPage(page)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="layer-upgrade-changes">
          <h3>Changed elements</h3>
          <Changes preview={preview} />
        </div>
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
  );
}
