import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import '../tokens/primitive.css';
import '../tokens/semantic.css';
import '../tokens/components/style-panel.css';
import '../tokens/components/shell.css';
import '../tokens/components/ui.css';
import '../tokens/components/panels.css';
import './base.css';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
createRoot(root).render(<App />);
