// consumer: editor session — routes "choose an asset" requests to the Assets panel (#706)
//
// A field asks through assetPick.ts; this hook answers by switching the
// Manager to Assets, and switches back to wherever the user was once they
// pick (to the Structure, revealing the node) or cancel.

import { useCallback, useRef } from "react";
import { useSubscription } from "../../framework";
import { onAssetRequest, clearAssetRequest } from "./assetPick.js";
import { useWorkspaceStore } from "../../client/workspace/useWorkspaceStore.ts";
import { STRUCTURE_TAB } from "../../primitives/ui/managerViewIds.ts";
import { useSelectionStore } from "../../client/selection/useSelectionStore";

export function useAssetPick() {
  const tabBeforePick = useRef<string | null>(null);

  const endAssetPick = useCallback((picked?: boolean | Event) => {
    clearAssetRequest();
    useWorkspaceStore.getState().setAssetPick(null);
    if (useWorkspaceStore.getState().manager.view === "assets") {
      useWorkspaceStore.getState().setView("manager", picked === true ? STRUCTURE_TAB : tabBeforePick.current || STRUCTURE_TAB);
    }
    tabBeforePick.current = null;
    if (picked === true) useSelectionStore.getState().setRevealTick((n) => n + 1);
  }, []);

  useSubscription(() => {
    return onAssetRequest((req) => {
      if (!req) return;
      useWorkspaceStore.getState().setAssetPick({
        ...req,
        onPick: (rel, entry) => {
          req.onPick(rel, entry);
          endAssetPick(true);
        },
      });
      const currentView = useWorkspaceStore.getState().manager.view;
      if (currentView !== "assets") tabBeforePick.current = currentView;
      useWorkspaceStore.getState().setView("manager", "assets");
    });
  }, [endAssetPick]);

  return { endAssetPick };
}
