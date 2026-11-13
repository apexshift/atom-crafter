// consumer: editor shell — manager panel rail, with Tours in the footer above Keyboard Shortcuts.
// Panel.Rail must be a direct child of Panel; this component owns that Panel.
import type { ReactNode } from "react";
import Button from "../ui/Button.tsx";
import Panel from "../ui/Panel.tsx";
import ShortcutTooltip from "../shortcuts/ShortcutTooltip.tsx";
import { KeyboardIcon } from "../icons/index.ts";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import type { RailTab } from "../ui/Rail.tsx";

export function ManagerRail({
  groups,
  footerTabs,
  children,
}: {
  groups: RailTab[][];
  footerTabs: RailTab[];
  children?: ReactNode;
}) {
  const shortcutsOpen = useWorkspaceStore((s) => s.shortcutsOpen);
  return (
    <Panel name="manager">
      <Panel.Rail
        groups={groups}
        footerTabs={footerTabs}
        footer={
          <ShortcutTooltip commandId="showShortcuts" side="left" align="center">
            <Button
              className="rail-btn-foot"
              icon={<KeyboardIcon size={20} />}
              active={shortcutsOpen}
              aria-label="Keyboard Shortcuts"
              onClick={() => useWorkspaceStore.getState().setShortcutsOpen(!useWorkspaceStore.getState().shortcutsOpen)}
            />
          </ShortcutTooltip>
        }
      />
      {children}
    </Panel>
  );
}
