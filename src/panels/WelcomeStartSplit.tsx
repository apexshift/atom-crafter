// consumer: Welcome Start split — Atom Design System face and the other starts
import { useState } from 'react';

export type WelcomeStartSplitProps = {
  onAtom: () => void;
  onLumos: () => void;
  onWordpress: () => void;
  onEmpty: () => void;
};

const FACE = 'Atom Design System';

export default function WelcomeStartSplit({
  onAtom,
  onLumos,
  onWordpress,
  onEmpty,
}: WelcomeStartSplitProps) {
  const [open, setOpen] = useState(false);
  const items = [
    { label: FACE, onClick: onAtom, current: true },
    { label: 'Start from Lumos', onClick: onLumos, current: false },
    { label: 'WordPress Headless', onClick: onWordpress, current: false },
    { label: 'Empty Astro', onClick: onEmpty, current: false },
  ];

  const choose = (run: () => void) => {
    setOpen(false);
    run();
  };

  return (
    <div className="welcome-split">
      <button type="button" className="primary" onClick={() => choose(onAtom)}>
        {FACE}
      </button>
      <button
        type="button"
        className="primary welcome-split-more"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Other ways to start"
        onClick={() => setOpen((value) => !value)}
      >
        ▾
      </button>
      {open && (
        <div className="welcome-split-menu" role="menu" aria-label="Start a project">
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
