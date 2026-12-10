import { parseLocalImports } from '../electron-renderer/features/code/codeDockBinding.ts';
import { registerLocalImportParser } from '../electron-renderer/primitives/ui/localImports.ts';

registerLocalImportParser(parseLocalImports);

// Global test setup — runs before each test file under Vitest.
// Provides browser-API stubs that jsdom omits but React components expect.

// React 18 requires this flag in test environments to suppress act() warnings.
Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { value: true, writable: true });

// jsdom does not ship ResizeObserver; most React component tests stub it.
if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom's scrollIntoView is a no-op stub — React components call it safely.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function () {};
}

if (typeof globalThis.requestAnimationFrame !== 'function') {
  globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => Number(setTimeout(() => cb(Date.now()), 16));
}
if (typeof globalThis.cancelAnimationFrame !== 'function') {
  globalThis.cancelAnimationFrame = (id: number) => clearTimeout(id);
}

// Monaco can't boot under jsdom (document.queryCommandSupported, workers), and the
// IDE contract is tested at the controller seam (#589) — stand it in with a textarea.
vi.mock('../electron-renderer/features/ide/MonacoEditor.tsx', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ value, onChange }: { value: string; onChange: (text: string) => void }) =>
      createElement('textarea', {
        'data-testid': 'monaco-stub',
        value,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
      }),
  };
});
