// consumer: editor shell — overlay hosts: insert search, shortcuts, command palette, tours, busy, toast, confirm (#706)
import React from "react";
import { BusyOverlay, Toast, StaleClassesGuard } from "../workspace/WorkspaceOverlays.jsx";
import { ConfirmHost } from "../ui/ConfirmDialog.jsx";
import InsertSearch from "../ui/InsertSearch.jsx";
import ShortcutsPanel from "../panels/ShortcutsPanel.tsx";
import CommandPalette from "../shortcuts/CommandPalette.tsx";
import ToursMenu from "../ui/ToursMenu.tsx";
import CoachMark from "../ui/CoachMark.tsx";
import { useWorkspaceStore } from "../workspace/useWorkspaceStore.ts";
import { usePageStore } from "../page/usePageStore";
import type { Insertable } from "../page/pageModel";
import type { TourSession } from "../tours/useTourSession.ts";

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
  tours: Pick<
    TourSession,
    | "toursOpen"
    | "compassButtonRef"
    | "completedTourIds"
    | "startTour"
    | "resetTours"
    | "tourResolved"
    | "handleTourPrev"
    | "handleTourNext"
    | "dismissTour"
  >;
};

export function EditorOverlays({ insertables, onInsert, tours }: EditorOverlaysProps) {
  const insertOpen = useWorkspaceStore((s) => s.insertOpen);
  const shortcutsOpen = useWorkspaceStore((s) => s.shortcutsOpen);
  const commandPaletteOpen = useWorkspaceStore((s) => s.commandPaletteOpen);
  const editingComponent = usePageStore((s) => s.currentPage?.kind === "component");
  const { toursOpen, compassButtonRef, tourResolved } = tours;

  const toursMenu = () => {
    if (!toursOpen || !compassButtonRef.current) return null;
    const rect = compassButtonRef.current.getBoundingClientRect();
    return (
      <ToursMenu
        style={{ top: rect.bottom + 4, left: rect.left }}
        completedIds={tours.completedTourIds}
        onStart={tours.startTour}
        onReset={tours.resetTours}
      />
    );
  };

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

      {toursMenu()}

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
