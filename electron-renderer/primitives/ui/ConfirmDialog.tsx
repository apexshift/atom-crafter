import React, { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

// Asking before something irreversible.
//
// The browser's own `confirm()` is a different application interrupting this
// one: system chrome, system typography, a title bar naming localhost, and two
// buttons that cannot say what they do beyond OK and Cancel. Next to a window
// this carefully drawn it reads as a bug.
//
// So this is the same question in the app's own modal, with two differences
// that matter beyond looks:
//
//   - The buttons say the action. "Delete branch" and "Cancel" can be told
//     apart at a glance; "OK" and "Cancel" have to be read back against a
//     question you have already stopped looking at.
//   - Anything destructive is marked as such and starts with the SAFE button
//     focused, so a stray Return key cannot delete anything.
//
// Called as a function, because a confirm is a question with an answer and
// reads best as one:
//
//   if (!(await confirmDialog({ title: '…', confirmLabel: 'Delete' }))) return;

export type ConfirmCheckbox = {
  label: string;
  hint?: string;
  defaultChecked?: boolean;
};

export type ConfirmDialogOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Optional middle action (e.g. Discard between Cancel and Save). */
  secondaryLabel?: string;
  danger?: boolean;
  checkbox?: ConfirmCheckbox | null;
  dismissOnEscape?: boolean;
};

export type ConfirmDialogResult = false | true | 'secondary' | 'dismiss' | { checked: boolean };

type AskState = ConfirmDialogOptions & {
  resolve: (value: ConfirmDialogResult) => void;
};

type OpenAsk = (ask: AskState) => void;

let open: OpenAsk | null = null; // set by the host below while it is mounted

/**
 * Ask, and resolve true if they agree.
 *
 * `body` may be a string or any node. `danger` colours the confirm button and
 * focuses Cancel instead of it.
 *
 * `checkbox` — `{ label, defaultChecked, hint }` — adds one tick box for a
 * decision that belongs WITH the question rather than after it. Given one, the
 * answer resolves as `{ checked }` instead of `true`, which is still truthy,
 * so `if (!(await confirmDialog(…))) return;` reads the same either way.
 */
export function confirmDialog({
  title,
  body = null,
  confirmLabel = 'Continue',
  cancelLabel = 'Cancel',
  secondaryLabel,
  danger = false,
  checkbox = null,
  dismissOnEscape = false,
}: ConfirmDialogOptions = { title: '' }): Promise<ConfirmDialogResult> {
  return new Promise((resolve) => {
    if (!open) {
      // The host is always mounted in practice; if it somehow is not, answer
      // "no" rather than falling back to a system dialog or hanging. Nothing
      // that asks this question should proceed unasked.
      console.error('confirmDialog: no <ConfirmHost /> is mounted; answering no.');
      resolve(false);
      return;
    }
    open({
      title,
      body,
      confirmLabel,
      cancelLabel,
      secondaryLabel,
      danger,
      checkbox,
      dismissOnEscape,
      resolve,
    });
  });
}

/** Mounted once, near the root. Renders whatever question is being asked. */
export function ConfirmHost(): React.JSX.Element | null {
  const [ask, setAsk] = useState<AskState | null>(null);
  const [checked, setChecked] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (ask) setChecked(ask.checkbox?.defaultChecked ?? false);
  }, [ask]);

  useEffect(() => {
    open = setAsk;
    return () => {
      open = null;
    };
  }, []);

  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = 'confirm-dialog-title';

  // The safe button takes focus on a destructive question, so Return cannot
  // confirm something unrecoverable by accident.
  useEffect(() => {
    if (!ask) return;
    const el = ask.danger ? cancelRef.current : confirmRef.current;
    el?.focus();
  }, [ask]);

  useEffect(() => {
    if (!ask) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        answer(ask.dismissOnEscape ? 'dismiss' : false);
      } else if (e.key === 'Enter' && !ask.danger) {
        // Only where the answer is recoverable. On a destructive question
        // Return does nothing, and the button has to be chosen deliberately.
        e.preventDefault();
        answer(true);
      } else if (e.key === 'Tab') {
        // Trap focus within the dialog.
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ));
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    // Capture, so the app's own Escape and Enter handling does not act on a
    // key that was meant for this.
    document.addEventListener('keydown', onKey, true); // widget-local: Escape answers no, Enter answers yes — the dialog's own keys.
    return () => document.removeEventListener('keydown', onKey, true);
  });

  const answer = (value: ConfirmDialogResult) => {
    if (!ask) return;
    // With a tick box the answer is not just yes or no — it is yes-and-what.
    ask.resolve(value === true && ask.checkbox ? { checked } : value);
    setAsk(null);
  };

  if (!ask) return null;

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && answer(ask.dismissOnEscape ? 'dismiss' : false)}
    >
      <div ref={dialogRef} className="modal confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <div id={titleId} className="modal-header">{ask.title}</div>
        {(ask.body || ask.checkbox) && (
          <div className="modal-body confirm-body">
            {ask.body}
            {ask.checkbox && (
              <label className="confirm-check">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                />
                <span>
                  {ask.checkbox.label}
                  {ask.checkbox.hint && <em className="confirm-check-hint">{ask.checkbox.hint}</em>}
                </span>
              </label>
            )}
          </div>
        )}
        <div className="modal-footer">
          <button type="button" ref={cancelRef} onClick={() => answer(false)}>
            {ask.cancelLabel}
          </button>
          {ask.secondaryLabel ? (
            <button type="button" onClick={() => answer('secondary')}>
              {ask.secondaryLabel}
            </button>
          ) : null}
          <button
            type="button"
            ref={confirmRef}
            className={ask.danger ? 'danger' : 'primary'}
            onClick={() => answer(true)}
          >
            {ask.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
