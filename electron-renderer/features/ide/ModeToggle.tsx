// consumer: title-bar Mode toggle (Visual | Code) when a project is open (#590, #861).
// Reuses the shared SegmentedControl chrome; placed immediately before the
// project name.

import SegmentedControl from "../../primitives/ui/SegmentedControl.tsx";
import { CanvasIcon, CodeIcon } from "../../primitives/icons/index.ts";
import type { EditorMode } from "./ideModeController.ts";

const OPTIONS = [
  {
    value: "visual" as const,
    label: <><CanvasIcon size={13} />Visual</>,
  },
  {
    value: "ide" as const,
    label: <><CodeIcon size={13} />Code</>,
  },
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
