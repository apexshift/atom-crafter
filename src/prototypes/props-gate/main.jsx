// PROTOTYPE (throwaway) entry for #385. Dev-only.
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../tokens/primitive.css';
import '../../tokens/semantic.css';
import '../../tokens/components/shell.css';
import '../../tokens/components/ui.css';
import '../../tokens/components/panels.css';
import '../../base.css';
import PropsGatePrototype from './PropsGatePrototype.jsx';

if (import.meta.env.PROD) throw new Error('props-gate prototype must not ship');

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(<PropsGatePrototype />);
