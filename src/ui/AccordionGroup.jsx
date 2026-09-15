import React, { useState } from 'react';
import { ChevronRightIcon, ChevronDownIcon } from './Icons.jsx';

export default function AccordionGroup({ label, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="palette-accordion">
      <button
        type="button"
        className="palette-accordion-header"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="palette-accordion-chevron">
          {open ? <ChevronDownIcon size={12} /> : <ChevronRightIcon size={12} />}
        </span>
        {label}
      </button>
      {open && <div className="palette-accordion-body">{children}</div>}
    </div>
  );
}
