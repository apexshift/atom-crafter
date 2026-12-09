// consumer: Welcome split — a face action and a menu of the other ways in
import { useState } from 'react';

export type WelcomeSplitItem = {
  label: string;
  onClick: () => void;
  current?: boolean;
};

export type WelcomeSplitProps = {
  face: string;
  onFace: () => void;
  items: WelcomeSplitItem[];
  accent?: boolean;
  moreLabel: string;
  menuLabel: string;
  split: string;
};

export default function WelcomeSplit({
  face,
  onFace,
  items,
  accent = false,
  moreLabel,
  menuLabel,
  split,
}: WelcomeSplitProps) {
  const [open, setOpen] = useState(false);

  const choose = (run: () => void) => {
    setOpen(false);
    run();
  };

  const tone = accent ? 'primary' : undefined;

  return (
    <div className="welcome-split" data-split={split}>
      <button type="button" className={tone} onClick={() => choose(onFace)}>
        {face}
      </button>
      <button
        type="button"
        className={tone ? `${tone} welcome-split-more` : 'welcome-split-more'}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={moreLabel}
        onClick={() => setOpen((value) => !value)}
      >
        ▾
      </button>
      {open && (
        <div className="welcome-split-menu" role="menu" aria-label={menuLabel}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              aria-current={item.current ? 'true' : undefined}
              onClick={() => choose(item.onClick)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
