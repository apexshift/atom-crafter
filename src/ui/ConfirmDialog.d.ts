import type { ReactNode } from 'react';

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
  danger?: boolean;
  checkbox?: ConfirmCheckbox | null;
};

export type ConfirmDialogResult = false | true | { checked: boolean };

export function confirmDialog(options?: ConfirmDialogOptions): Promise<ConfirmDialogResult>;

export function ConfirmHost(): JSX.Element;
