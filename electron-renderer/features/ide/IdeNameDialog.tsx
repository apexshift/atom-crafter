// consumer: IDE File tree name prompt for New file / folder / Rename (#594).

import { useRef, useState } from 'react';
import { useDomListener, useFocusOnMount } from '../../framework/index.ts';

export type IdeNameDialogProps = {
  title: string;
  initialValue?: string;
  confirmLabel?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
};

export default function IdeNameDialog({
  title,
  initialValue = '',
  confirmLabel = 'Create',
  onSubmit,
  onCancel,
}: IdeNameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useFocusOnMount(inputRef, { select: true });

  // widget-local: Enter / Escape answer the name dialog — its own keys.
  useDomListener(
    () => document,
    'keydown',
    (e) => {
      if (e instanceof KeyboardEvent && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    },
    { capture: true },
  );

  const submit = () => {
    onSubmit(value);
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        className="modal confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">{title}</div>
        <div className="modal-body confirm-body">
          <input
            ref={inputRef}
            className="ide-name-input"
            value={value}
            aria-label={title}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="modal-footer">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" onClick={submit}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
