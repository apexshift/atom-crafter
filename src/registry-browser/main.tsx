// consumer: entry for the dev-only Registry Browser window (#552).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens/primitive.css';
import '../tokens/semantic.css';
import '../tokens/components/shell.css';
import '../base.css';
import '../styles.css';
import './registry-browser.css';
import RegistryBrowser from './RegistryBrowser.tsx';

// Trigger self-registration of all style sections and manager views.
import '../style-panel/loadStyleSections.ts';
import '../ui/loadManagerViews.ts';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
createRoot(root).render(<RegistryBrowser />);
