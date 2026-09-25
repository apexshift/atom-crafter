import type { ReactNode } from 'react';

// What a colocated `*.examples.tsx` file default-exports, beside the widget it
// describes.

export type CatalogueExample = {
  label: string;
  render: () => ReactNode;
  // Set when the example cannot render without the real app; the reason is
  // shown in place of the example, which stays listed.
  needsRealApp?: string;
  // Set for a widget that covers the page when open (a floating window, a
  // popover, a palette). It stays hidden until the reader asks to show it, so
  // it never hides the rest of the catalogue.
  overlay?: boolean;
};

export type CatalogueEntry = {
  name: string;
  description: string;
  // Sidebar group. Defaults to the folder the examples file sits in.
  category?: string;
  examples: CatalogueExample[];
};
