// consumer: editor shell — manager panel rail. Code and Terminal sit above Tours and Keyboard Shortcuts.
// Panel.Rail must be a direct child of Panel; this component owns that Panel.
import { useContext, type ReactNode } from "react";
import Button from "../primitives/ui/Button.tsx";
import Panel from "../primitives/ui/Panel.tsx";
import ShortcutTooltip from "../primitives/shortcuts/ShortcutTooltip.tsx";
import { AppModeContext } from "./shortcuts/appModeContext";
import { matchEvent } from "./shortcuts/matcher";
import { CodeIcon, KeyboardIcon, TerminalIcon } from "../primitives/icons/index.ts";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import type { RailTab } from "../primitives/ui/Rail.tsx";

function toggleCodeDock() {
  const { codeOpen, openCode, closeCode } = useWorkspaceStore.getState();
  if (codeOpen) closeCode(); else openCode();
}

function toggleTerminal() {
  const { termOpen, openTerminal, closeTerminal } = useWorkspaceStore.getState();
  if (termOpen) closeTerminal(); else openTerminal();
}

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
  const codeOpen = useWorkspaceStore((s) => s.codeOpen);
  const termOpen = useWorkspaceStore((s) => s.termOpen);
  const appMode = useContext(AppModeContext);
  return (
    <Panel name="manager">
      <Panel.Rail
        groups={groups}
        footerTabs={footerTabs}
        matchCommand={(event) => matchEvent(event, appMode)}
        aboveFooter={
          <>
            <ShortcutTooltip commandId="toggleCodeDock" label={codeOpen ? "Hide Code" : "Show Code"} side="left" align="center">
              <Button
                icon={<CodeIcon size={20} />}
                active={codeOpen}
                data-tour="code-dock-trigger"
                aria-label={codeOpen ? "Hide Code" : "Show Code"}
                onClick={toggleCodeDock}
              />
            </ShortcutTooltip>
            <ShortcutTooltip commandId="toggleTerminal" label={termOpen ? "Hide Terminal" : "Show Terminal"} side="left" align="center">
              <Button
                icon={<TerminalIcon size={20} />}
                active={termOpen}
                aria-label={termOpen ? "Hide Terminal" : "Show Terminal"}
                onClick={toggleTerminal}
              />
            </ShortcutTooltip>
          </>
        }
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
