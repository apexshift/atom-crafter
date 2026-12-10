// consumer: editor shell — overlay hosts: insert search, shortcuts, command palette, tours, busy, toast, confirm (#706)
import React from "react";
import { BusyOverlay, Toast, StaleClassesGuard } from "../workspace/WorkspaceOverlays.jsx";
import { ConfirmHost } from "../primitives/ui/ConfirmDialog.jsx";
import InsertSearch from "../primitives/ui/InsertSearch.jsx";
import ShortcutsPanel from "./shortcuts/ShortcutsPanel.tsx";
import CommandPalette from "./shortcuts/CommandPalette.tsx";
import CoachMark from "../primitives/ui/CoachMark.tsx";
import { useWorkspaceStore } from "../client/workspace/useWorkspaceStore.ts";
import { usePageStore } from "../client/page/usePageStore";
import type { Insertable } from "../../engine/page/pageModel";
import type { TourSession } from "../features/tours/useTourSession.ts";

const workspace = () => useWorkspaceStore.getState();

/** Busy, toast, stale-classes guard and confirm — shared by the Welcome screen and the editor. */
export function BaseOverlays() {
  const busy = useWorkspaceStore((s) => s.busy);
  return (
    <>
      {busy && <BusyOverlay message={busy} />}
      <Toast />
      <StaleClassesGuard />
      <ConfirmHost />
    </>
  );
}

export type EditorOverlaysProps = {
  insertables: Insertable[];
  onInsert: React.ComponentProps<typeof InsertSearch>["onInsert"];
  tours: Pick<TourSession, "tourResolved" | "handleTourPrev" | "handleTourNext" | "dismissTour">;
};

export function EditorOverlays({ insertables, onInsert, tours }: EditorOverlaysProps) {
  const insertOpen = useWorkspaceStore((s) => s.insertOpen);
  const shortcutsOpen = useWorkspaceStore((s) => s.shortcutsOpen);
  const commandPaletteOpen = useWorkspaceStore((s) => s.commandPaletteOpen);
  const editingComponent = usePageStore((s) => s.currentPage?.kind === "component");
  const { tourResolved } = tours;

  return (
    <>
      {insertOpen && (
        <InsertSearch
          components={insertables}
          allowSlot={editingComponent}
          onInsert={onInsert}
          onClose={() => workspace().setInsertOpen(false)}
        />
      )}

      {shortcutsOpen && <ShortcutsPanel onClose={() => workspace().setShortcutsOpen(false)} />}

      {commandPaletteOpen && <CommandPalette onClose={() => workspace().setCommandPaletteOpen(false)} />}

      {tourResolved && (
        <CoachMark
          step={tourResolved.step}
          stepIndex={tourResolved.stepIndex}
          totalSteps={tourResolved.totalSteps}
          reference={tourResolved.element}
          ringReference={tourResolved.ringElement}
          {...(tourResolved.hint && { fallback: tourResolved.hint })}
          onPrev={tours.handleTourPrev}
          onNext={tours.handleTourNext}
          onDismiss={tours.dismissTour}
        />
      )}

      <BaseOverlays />
    </>
  );
}
