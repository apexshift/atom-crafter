/// <reference types="vite-plugin-svgr/client" />

declare module '*.svg?raw' {
  const content: string;
  export default content;
}

// Vite `?worker` imports return a Worker constructor class (#591 Monaco).
declare module '*?worker' {
  const workerConstructor: {
    new (): Worker;
  };
  export default workerConstructor;
}

// Monaco's built-in HTML Monarch grammar — the base of the IDE's astro language.
declare module 'monaco-editor/esm/vs/basic-languages/html/html.js' {
  import type { languages } from 'monaco-editor';
  export const conf: languages.LanguageConfiguration;
  export const language: languages.IMonarchLanguage;
}

interface MonacoEnvironment {
  getWorker(workerId: string, label: string): Worker;
}

// Ambient declarations for globals the tsc gate must know about.

// Vite injects import.meta.env; we don't pull in vite/client types repo-wide.
interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
  // Vite's build-time glob, declared here for the widget catalogue only.
  glob<T = unknown>(
    pattern: string | string[],
    options: { eager: true; query?: string; import?: string },
  ): Record<string, T>;
  glob<T = unknown>(
    pattern: string | string[],
    options?: { eager?: false; query?: string; import?: string },
  ): Record<string, () => Promise<T>>;
}

// jsdom exposes DOM constructors on the window object; TypeScript's Window
// interface doesn't model them as indexed properties, so we add the ones
// our test helpers need.
interface Window {
  Element: typeof Element;
  Range: typeof Range;
  MutationObserver: typeof MutationObserver;
  Node: typeof Node;
  MouseEvent: typeof MouseEvent;
  MessageEvent: typeof MessageEvent;
  MonacoEnvironment?: MonacoEnvironment;
}

// The Webflow designer API — present only in the Webflow editor context.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const webflow: any;

// Dev-only virtual module served by cataloguePropsPlugin in vite.config.mjs.
declare module 'virtual:props/*' {
  import type { PropItem } from 'react-docgen-typescript';
  const props: Record<string, PropItem>;
  export default props;
}
