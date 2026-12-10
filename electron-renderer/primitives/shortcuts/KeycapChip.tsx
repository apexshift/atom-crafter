import React from 'react';

interface KeycapChipProps {
  /** Display parts from acceleratorParts() — never a raw accelerator string. */
  parts: string[];
}

/**
 * Renders one keyboard shortcut as a row of keycap chips.
 *
 * Accepts only the parts array produced by `acceleratorParts`, so every key
 * shown in the app went through the same formatter and nothing can sneak in a
 * raw accelerator or a hand-formatted glyph string.
 */
export default function KeycapChip({ parts }: KeycapChipProps) {
  return (
    <span className="keycap-row">
      {parts.map((part, i) => (
        <kbd key={i} className="keycap">
          {part}
        </kbd>
      ))}
    </span>
  );
}
