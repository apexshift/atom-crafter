export const title = "Document writer";

export const colors = {
  Idle: "blue",
  Open: "orange",
  Saving: "teal",
  Blocked: "pink",
};

export function group(v) {
  if (v.status === "clean") return "Idle";
  if (v.status === "editing") return "Open";
  if (v.status === "writing" || v.status === "failed") return "Saving";
  return "Blocked";
}

export function state(v) {
  if (v.status === "clean") return "Clean";
  if (v.status === "editing") return "Editing";
  if (v.status === "writing") return "Saving";
  if (v.status === "conflict") return "Conflict";
  return "Save failed";
}

export function step(action, from) {
  if (action === "Intent") return "you edit";
  if (action === "DiskChanged") return "the file changes on disk";
  if (action === "StartWrite") return "you save";
  if (action === "WriteOk") return "the save lands";
  if (action === "WriteFailed") return "the save fails";
  if (action === "Resolve" && from.status === "conflict") return "you keep your edit";
  if (action === "Resolve") return "you retry the save";
  return action;
}
