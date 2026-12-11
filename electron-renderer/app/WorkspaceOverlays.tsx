// consumer: compositor overlays — busy spinner and toast, mounted by App.tsx.
import { useEffect } from "react";
import { useWorkspaceStore, selectToast } from "../client/workspace/useWorkspaceStore.ts";
import {
  useSelectionStore,
  selectAnchorId,
  selectClassesForId,
  selectClassesTick,
} from "../client/selection/useSelectionStore.ts";

export function BusyOverlay({ message }: { message: string }) {
  return (
    <div className="busy-overlay">
      <div className="spinner" />
      <div>{message}</div>
    </div>
  );
}

export function Toast() {
  const toast = useWorkspaceStore(selectToast);
  if (!toast) return null;
  return <div className={`toast ${toast.kind}`}>{toast.msg}</div>;
}

// Hitch island (#693): class reports must not re-render the compositor.
export function StaleClassesGuard() {
  const selectedId = useSelectionStore(selectAnchorId);
  const classesForId = useSelectionStore(selectClassesForId);
  const classesTick = useSelectionStore(selectClassesTick);
  useEffect(() => {
    if (classesForId === selectedId) return undefined;
    const t = setTimeout(() => {
      if (useSelectionStore.getState().selectedClasses.length) {
        useSelectionStore.getState().setSelectedClasses([]);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [selectedId, classesTick, classesForId]);
  return null;
}
