import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '../primitives/tokens/primitive.css';
import '../primitives/tokens/semantic.css';
import '../primitives/tokens/components/style-panel.css';
import '../primitives/tokens/components/shell.css';
import '../primitives/tokens/components/ui.css';
import '../primitives/tokens/components/panels.css';
import './base.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
createRoot(root).render(<App />);
