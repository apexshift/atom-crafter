// consumer: title-bar Mode toggle (Visual | IDE) when a project is open (#590).
// Reuses the shared SegmentedControl chrome; placed immediately after the
// site title.

import SegmentedControl from "../style-panel/components/SegmentedControl.tsx";
import type { EditorMode } from "./ideModeController.ts";

const OPTIONS = [
  { value: "visual" as const, label: "Visual" },
  { value: "ide" as const, label: "Code" },
];

export type ModeToggleProps = {
  value: EditorMode;
  onChange: (mode: EditorMode) => void;
  disabled?: boolean;
};

export default function ModeToggle({
  value,
  onChange,
  disabled,
}: ModeToggleProps) {
  return (
    <SegmentedControl
      className="mode-toggle"
      ariaLabel="Editor mode"
      widthMode="hug"
      value={value}
      options={OPTIONS}
      onChange={onChange}
      disabled={disabled}
    />
  );
}
