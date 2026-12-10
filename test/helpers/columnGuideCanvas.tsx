// Shared preview-pane harness for column guide canvas tests.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { vi } from 'vitest';
import PreviewPane from '../../electron-renderer/app/canvas/PreviewPane.tsx';
import { AppModeContext } from '../../electron-renderer/app/shortcuts/appModeContext.ts';
import { DEFAULT_BREAKPOINTS } from '../../shared/breakpoints.ts';
import {
  DEFAULT_COLUMN_GUIDES,
  type ColumnGuidesSettings,
} from '../../shared/columnGuides.ts';
import { MSG } from '../../shared/canvasProtocol.ts';
import { armColumnGuideFrame } from './columnGuideFrame.ts';
import { bp } from './breakpoints';

type BridgeFn = (...args: unknown[]) => unknown;

function isBridgeFn(value: unknown): value is BridgeFn {
  return typeof value === 'function';
}

export const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const overlayInfo = () => ({ label: 'h1', kind: 'element', tag: 'h1', nodeKind: 'element' });

export const columnGuideFile: { read: ColumnGuidesSettings } = { read: { ...DEFAULT_COLUMN_GUIDES } };
export const writes: ColumnGuidesSettings[] = [];
export const bridgeCalls: string[] = [];

function makeBridge() {
  const base: Record<string, unknown> = {
    platform: 'darwin',
    closeProject: async () => ({ ok: true }),
    columnGuidesRead: async () => columnGuideFile.read,
    columnGuidesWrite: async (payload: ColumnGuidesSettings) => {
      writes.push(payload);
      return { ok: true };
    },
    writePage: async () => ({ ok: true }),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(target, prop)) {
        const value = target[prop];
        if (isBridgeFn(value)) {
          return (...args: unknown[]) => {
            bridgeCalls.push(prop);
            return value(...args);
          };
        }
        return value;
      }
      if (typeof prop === 'string' && prop.startsWith('on')) return () => () => {};
      return async () => null;
    },
  });
}

function Host({ props }: { props: Partial<React.ComponentProps<typeof PreviewPane>> }) {
  const noop = () => {};
  return (
    <AppModeContext.Provider value={{ preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false, designSystem: false }}>
      <PreviewPane
        spacingHover={null} devUrl="http://localhost:4321" devStatus="on" devLog={[]} devDiag={null}
        pathScope="" route="/" refreshKey={0} crumbs={[]} projectPath="/proj-a"
        selPath="0" navHoverPath="1" overlayInfo={overlayInfo}
        focusPath={null} focusOcc={null} focusWhole={false}
        breakpoints={DEFAULT_BREAKPOINTS} activeBreakpoint={bp('desktop')}
        onCrumb={noop} onRefresh={noop} onRestart={noop} onSelectPath={noop} onOpenPath={noop}
        onSelectedClasses={noop} onRenderedPaths={noop} onNodeStates={noop} onNodeClasses={noop}
        onBreakpointsChange={noop} onBreakpointSetBase={noop} onBreakpointPause={noop} onBreakpointDelete={noop}
        onActiveBreakpointChange={noop}
        {...props}
      />
    </AppModeContext.Provider>
  );
}

export function installColumnGuideBridge(): void {
  vi.stubGlobal('bridge', makeBridge());
}

export async function renderColumnGuides(
  root: Root,
  container: HTMLElement,
  props: Partial<React.ComponentProps<typeof PreviewPane>> = {},
) {
  armColumnGuideFrame(container);
  await act(async () => {
    root.render(<Host props={props} />);
    await settle(30);
  });
  armColumnGuideFrame(container);
}

export function guidesOf(container: HTMLElement): HTMLElement | null {
  return container.querySelector('iframe')?.contentDocument?.querySelector<HTMLElement>('[aria-label="Column guides"]') ?? null;
}

export function bandColour(el: HTMLElement): string {
  return (el.style.backgroundColor || el.style.background).replace(/\s/g, '').toLowerCase();
}

export function guidesButton(container: HTMLElement): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>('button[aria-label="Guides"]');
}

export function guidesDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"][aria-label="Column guide settings"]');
}

export function setField(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('input value setter missing');
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export function commitField(el: HTMLInputElement, value: string) {
  setField(el, value);
  // React's onBlur listens for focusout at the root. Native blur does not bubble.
  el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

export async function tellPreviewReady(container: HTMLElement): Promise<void> {
  const frame = container.querySelector('iframe')?.contentWindow;
  if (!frame) throw new Error('canvas iframe not found');
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data: { type: MSG.canvasReady }, source: frame }));
    await settle(20);
  });
}
