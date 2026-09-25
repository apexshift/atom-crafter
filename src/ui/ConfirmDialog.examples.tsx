import React from 'react';
import { confirmDialog, ConfirmHost } from './ConfirmDialog.tsx';
import type { CatalogueEntry } from '../catalogue/types.ts';

function Trigger({ label, options }: { label: string; options: Parameters<typeof confirmDialog>[0] }): React.JSX.Element {
  return (
    <>
      <button type="button" onClick={() => void confirmDialog(options)}>{label}</button>
      <ConfirmHost />
    </>
  );
}

const entry: CatalogueEntry = {
  name: 'ConfirmDialog',
  description: 'In-app replacement for the native confirm prompt; call confirmDialog() anywhere and mount ConfirmHost once.',
  examples: [
    { label: 'Plain', render: () => <Trigger label="Ask" options={{ title: 'Save changes?' }} /> },
    { label: 'Destructive', render: () => <Trigger label="Delete" options={{ title: 'Delete page?', body: 'This cannot be undone.', danger: true, confirmLabel: 'Delete' }} /> },
    { label: 'With checkbox', render: () => <Trigger label="Discard" options={{ title: 'Discard?', checkbox: { label: 'Also delete the branch', hint: 'Cannot be recovered' } }} /> },
  ],
};

export default entry;
