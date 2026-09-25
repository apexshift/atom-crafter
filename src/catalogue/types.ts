import type { ReactNode } from 'react';

// What a colocated `*.examples.tsx` file default-exports, beside the widget it
// describes.

export type CatalogueExample = {
  label: string;
  render: () => ReactNode;
  // Set when the example cannot render without the real app; the reason is
  // shown in place of the example, which stays listed.
  needsRealApp?: string;
};

export type CatalogueEntry = {
  name: string;
  description: string;
  examples: CatalogueExample[];
};
