import { useState } from 'react';
import { useExternalSync, useLoad } from '../../framework/index.ts';
import { LayerUpgradeDialog, type DialogOutcome } from './LayerUpgradeDialog.tsx';
import { declineUpgrade, planUpgrade, type LayerPreviewDeps, type LayerUpgradeDeps } from './layerUpgradeSteps.ts';
import './layer-upgrade.css';

let openDialog: (() => void) | null = null;

const hiddenThisSession = new Set<string>();

export function openLayerUpgrade(): void {
  openDialog?.();
}

async function offersUpgrade(): Promise<boolean> {
  const preview = await planUpgrade([]);
  return preview.marker === null && preview.writes.length > 0;
}

function LayerUpgradeBanner({ onReview, onDismiss, onDecline }: { onReview: () => void; onDismiss: () => void; onDecline: () => void }) {
  return (
    <section className="layer-upgrade-banner" aria-label="Cascade layers upgrade">
      <span className="layer-upgrade-banner-text">
        <strong>This project's styles don't use cascade layers.</strong> Upgrade them so an element class wins over
        shared styles. You choose the files first.
      </span>
      <button type="button" className="layer-upgrade-banner-primary" onClick={onReview}>
        Upgrade styles…
      </button>
      <button type="button" onClick={onDismiss}>
        Not now
      </button>
      <button type="button" onClick={onDecline}>
        Don't upgrade
      </button>
    </section>
  );
}

export type LayerUpgradeHostProps = LayerUpgradeDeps & LayerPreviewDeps & { projectPath: string };

export function LayerUpgradeHost(props: LayerUpgradeHostProps) {
  const { projectPath, showToast } = props;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [, setHiddenCount] = useState(hiddenThisSession.size);
  const offer = useLoad(offersUpgrade, [projectPath]);

  useExternalSync(() => {
    openDialog = () => setDialogOpen(true);
    return () => {
      openDialog = null;
    };
  }, []);

  const hide = () => {
    hiddenThisSession.add(projectPath);
    setHiddenCount(hiddenThisSession.size);
  };

  const decline = async () => {
    try {
      await declineUpgrade();
      hide();
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const close = (outcome: DialogOutcome) => {
    setDialogOpen(false);
    hide();
    if (outcome === 'declined') showToast('The banner will not ask again. Data Sources still offers the upgrade.', 'info');
  };

  const showBanner =
    offer.status === 'ready' && offer.value && !dialogOpen && !hiddenThisSession.has(projectPath);

  return (
    <>
      {showBanner && <LayerUpgradeBanner onReview={() => setDialogOpen(true)} onDismiss={hide} onDecline={() => void decline()} />}
      {dialogOpen && <LayerUpgradeDialog deps={props} onClose={close} />}
    </>
  );
}
