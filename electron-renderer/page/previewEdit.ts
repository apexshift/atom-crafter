// consumer: usePageModel.applyMutation, and the dropdowns that preview an option on hover (ui/Select.tsx).
//
// A dropdown previews the option under the pointer by writing it, so the
// canvas shows it — but a preview isn't an edit, and recording it put a row in
// the Undo history (and a ⌘Z) for every option hovered (#762). The write path
// is synchronous from the dropdown down to applyMutation, through several
// panel layers that know nothing about previews, so the dropdown marks the
// call instead of every layer passing a flag along.

let depth = 0;

/** Run `write` as a preview: its page edits show, and record no undo step. */
export function asPreview<T>(write: () => T): T {
  depth += 1;
  try {
    return write();
  } finally {
    depth -= 1;
  }
}

/** Whether the edit being made right now is a preview. */
export function isPreviewing(): boolean {
  return depth > 0;
}
