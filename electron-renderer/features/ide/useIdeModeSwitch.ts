// consumer: editor session — switching between visual and IDE mode (#706)
//
// Leaving IDE mode with unsaved buffers asks first: apply them, discard
// them, or stay (ADR-0013). The confirm lives here because it needs the
// confirm host; the controller itself stays UI-free.

import { useCallback } from "react";
import { confirmDialog } from "../../primitives/ui/ConfirmDialog.jsx";
import type { IdeModeController } from "./ideModeController.ts";

export type IdeModeSwitchDeps = {
  ideController: IdeModeController;
  enterIdeMode: () => Promise<void>;
  absToRel: (abs: string) => string;
  showToast: (msg: string, kind?: string) => void;
};

export function useIdeModeSwitch({ ideController, enterIdeMode, absToRel, showToast }: IdeModeSwitchDeps) {
  const leaveIdeMode = useCallback(async () => {
    const { dirtyLeaveBody } = await import("./dirtyPathSummary.ts");
    let result = await ideController.leaveIde();
    if (!result.ok && result.reason === "dirty") {
      const answer = await confirmDialog({
        title: "Apply changes before leaving IDE?",
        body: dirtyLeaveBody((result.dirtyPaths || []).map(absToRel)),
        confirmLabel: "Apply",
        secondaryLabel: "Discard",
        cancelLabel: "Cancel",
      });
      if (answer === false) return;
      result = await ideController.leaveIde({ action: answer === "secondary" ? "discard" : "apply" });
    }
    if (!result.ok && result.reason === "write") {
      showToast(result.error || "Couldn't save files", "error");
    }
  }, [ideController, showToast, absToRel]);

  const requestEditorMode = useCallback(async (next: string) => {
    if (next === "ide") await enterIdeMode();
    else await leaveIdeMode();
  }, [enterIdeMode, leaveIdeMode]);

  const toggleIdeMode = useCallback(async () => {
    if (ideController.getMode() === "ide") await leaveIdeMode();
    else await enterIdeMode();
  }, [ideController, enterIdeMode, leaveIdeMode]);

  return { leaveIdeMode, requestEditorMode, toggleIdeMode };
}
