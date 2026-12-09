// AppMode context (#150): the one place the app-mode object is published.
//
// App assembles one AppMode per render from its state and wraps its tree
// with <AppModeContext.Provider value={appMode}>. Every listener that needs
// to ask "what mode is the app in?" reads it here rather than assembling its
// own copy.
//
// Kept separate from the matcher so the matcher stays a pure function of its
// arguments and has no React dependency.

import { createContext } from 'react';
import type { AppMode } from './matcher';

export { type AppMode } from './matcher';

export const AppModeContext = createContext<AppMode>({
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
  designSystem: false,
});
