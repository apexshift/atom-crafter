import { CSS_LAYERS_VERSION, type CssLayersMarker } from '../../../shared/cascadeLayers.ts';

export type ProjectSettingsDialogProps = {
  cssLayers: CssLayersMarker | null;
  onUpgrade: () => void;
  onClose: () => void;
};

export function ProjectSettingsDialog({ cssLayers, onUpgrade, onClose }: ProjectSettingsDialogProps) {
  const layered = cssLayers === CSS_LAYERS_VERSION;
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Project settings">
        <div className="modal-header">Project settings</div>
        <div className="modal-body">
          {layered ? (
            <p className="layer-upgrade-empty">This project already uses cascade layers.</p>
          ) : (
            <>
              <p className="layer-upgrade-empty">Offer this project one upgrade to cascade layers.</p>
              <button type="button" className="primary" onClick={onUpgrade}>
                Upgrade styles to layers
              </button>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
