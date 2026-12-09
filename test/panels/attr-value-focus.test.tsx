// @vitest-environment jsdom
// AttrEditor — value-field auto-focus after name commit (#620).
// When a new attribute's name is committed (the editor remounts with isNew=false),
// the value field must receive focus so the user can type the value immediately
// without having to click into it first.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { AttrEditor } from '../../electron-renderer/features/props/propAttributes.tsx';

const settle = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));

const EMPTY_CTX = {};

describe('AttrEditor — value-field focus after name commit (#620)', () => {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });

  const render = (node: React.ReactNode) =>
    act(async () => { root.render(node); await settle(20); });

  test('value field (BindInput) is focused on mount when isNew=false (#620)', async () => {
    // Simulates the state after the user commits a new attribute name:
    // AttrEditor remounts with the attr name set, isNew=false.
    // The value field must grab focus so keystrokes land in it immediately.
    await render(
      React.createElement(AttrEditor, {
        pos: { top: 100, left: 0, width: 240 },
        name: 'data-section',
        value: '',
        isNew: false,
        bindCtx: EMPTY_CTX,
        dataCtx: EMPTY_CTX,
        onCommitName: () => {},
        onChangeValue: () => {},
        onClose: () => {},
      }),
    );

    const bindInput = host.querySelector<HTMLElement>('.bind-input');
    expect(bindInput).not.toBeNull();
    expect(document.activeElement).toBe(bindInput);
  });

  test('name field is focused on mount when isNew=true', async () => {
    // Sanity check: the existing autoFocus={isNew} on the name <input> works.
    await render(
      React.createElement(AttrEditor, {
        pos: { top: 100, left: 0, width: 240 },
        name: '',
        value: '',
        isNew: true,
        bindCtx: EMPTY_CTX,
        dataCtx: EMPTY_CTX,
        onCommitName: () => {},
        onChangeValue: () => {},
        onClose: () => {},
      }),
    );

    const nameInput = host.querySelector<HTMLInputElement>('input');
    expect(nameInput).not.toBeNull();
    expect(document.activeElement).toBe(nameInput);
  });
});
