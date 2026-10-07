import React from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens/primitive.css';
import '../tokens/semantic.css';
import '../tokens/components/style-panel.css';
import '../tokens/components/shell.css';
import '../tokens/components/ui.css';
import '../tokens/components/panels.css';
import '../base.css';
import '../styles.css';
import './catalogue.css';
import { ipcFake } from '../ipc/ipcFake.ts';
import Catalogue from './Catalogue.tsx';
import { entries } from './entries.ts';

// Dev-only page: the fake bridge stands in for Electron's preload. This is the
// only non-test importer of ipcFake, so it never enters the app's module graph.
window.bridge = ipcFake;

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
createRoot(root).render(<Catalogue entries={entries} />);
