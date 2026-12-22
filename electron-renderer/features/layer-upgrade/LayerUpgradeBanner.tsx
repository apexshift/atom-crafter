import { CloseIcon } from '../../primitives/icons/index.ts';

export type LayerUpgradeBannerProps = {
  onUpgrade: () => void;
  onDecline: () => void;
  onDismiss: () => void;
};

export function LayerUpgradeBanner({ onUpgrade, onDecline, onDismiss }: LayerUpgradeBannerProps) {
  return (
    <div className="layer-upgrade-banner" role="status">
      <span className="layer-upgrade-banner-text">This project can use cascade layers.</span>
      <div className="layer-upgrade-banner-actions">
        <button type="button" className="primary" onClick={onUpgrade}>
          Upgrade styles to layers
        </button>
        <button type="button" onClick={onDecline}>
          Don&apos;t upgrade
        </button>
        <button type="button" className="ghost" aria-label="Dismiss layer upgrade" onClick={onDismiss}>
          <CloseIcon size={12} />
        </button>
      </div>
    </div>
  );
}
