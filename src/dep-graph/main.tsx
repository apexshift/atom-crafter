// consumer: entry for the dev-only Dependency Graph window (#553).
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../tokens/primitive.css';
import '../tokens/semantic.css';
import '../tokens/components/shell.css';
import '../base.css';
import '../styles.css';
import './dep-graph.css';
import DepGraph from './DepGraph.tsx';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}
createRoot(root).render(<DepGraph />);
