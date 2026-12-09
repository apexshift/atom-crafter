// @vitest-environment jsdom
// SwitchBranchModal — dirty-tree branch switch choice (#269).
//
// Seam: the modal's public props. It asks what to do with work that cannot
// follow a switch; the parent owns the git calls.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import SwitchBranchModal from '../../electron-renderer/features/git/SwitchBranchModal.tsx';

type MountOpts = {
  from?: string;
  to?: string;
  files?: string[];
  busy?: string | null;
  onCancel?: () => void;
  onLeaveHere?: () => void;
  onCommitFirst?: (message: string) => void;
};

// React tracks <input> value through a wrapped setter, so writing `.value`
// directly is invisible to its change detection — go through the native
// setter so the dispatched 'input' event reaches onChange.
function setValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('SwitchBranchModal — dirty branch switch', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });

  async function mount(opts: MountOpts = {}) {
    const onCancel = opts.onCancel ?? vi.fn();
    const onLeaveHere = opts.onLeaveHere ?? vi.fn();
    const onCommitFirst = opts.onCommitFirst ?? vi.fn();
    await act(async () => {
      root.render(
        React.createElement(SwitchBranchModal, {
          from: opts.from ?? 'main',
          to: opts.to ?? 'feature',
          files: opts.files ?? ['a.txt'],
          busy: opts.busy ?? null,
          onCancel,
          onLeaveHere,
          onCommitFirst,
        }),
      );
    });
    return { onCancel, onLeaveHere, onCommitFirst };
  }

  function dialog() {
    return host.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  }

  function footerButtons() {
    return [...host.querySelectorAll<HTMLButtonElement>('.modal-footer button')];
  }

  function button(label: string) {
    return footerButtons().find((b) => b.textContent?.trim() === label) ?? null;
  }

  test('shows the conflicting files, capping the list at five with "+N more"', async () => {
    const files = ['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt', 'f.txt', 'g.txt'];
    await mount({ files });

    expect(dialog()?.querySelector('.modal-header')?.textContent).toMatch(/can.?t come with you/i);

    const items = [...host.querySelectorAll('.dirty-files li')].map((li) => li.textContent?.trim());
    expect(items).toEqual(['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt', '+2 more']);
  });

  test('Cancel calls onCancel and leaves the tree alone (no leave / commit callbacks)', async () => {
    const { onCancel, onLeaveHere, onCommitFirst } = await mount();

    await act(async () => {
      button('Cancel')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onLeaveHere).not.toHaveBeenCalled();
    expect(onCommitFirst).not.toHaveBeenCalled();
  });

  test('"Leave them here" calls onLeaveHere — the parent owns the switch', async () => {
    const { onLeaveHere, onCommitFirst, onCancel } = await mount();

    await act(async () => {
      button('Leave them here')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(onLeaveHere).toHaveBeenCalledTimes(1);
    expect(onCommitFirst).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  test('"Commit first" sends the typed message; an empty field falls back to a default', async () => {
    const typed = await mount({ from: 'main' });
    const input = host.querySelector<HTMLInputElement>('.modal-body input')!;

    await act(async () => {
      setValue(input, '  WIP on nav  ');
    });

    await act(async () => {
      button('Commit first')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(typed.onCommitFirst).toHaveBeenCalledWith('WIP on nav');

    // Remount for the empty-message case so the first call doesn't pollute.
    await act(async () => {
      root.unmount();
    });
    host.innerHTML = '';
    root = createRoot(host);
    const empty = await mount({ from: 'main' });
    await act(async () => {
      button('Commit first')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(empty.onCommitFirst).toHaveBeenCalledWith('Update main');
  });

  test('Enter in the commit-message field triggers Commit first', async () => {
    const { onCommitFirst } = await mount({ from: 'main' });
    const input = host.querySelector<HTMLInputElement>('.modal-body input')!;

    await act(async () => {
      setValue(input, 'Save this');
    });

    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(onCommitFirst).toHaveBeenCalledWith('Save this');
  });

  test('buttons are disabled while busy and a spinner shows the progress label', async () => {
    await mount({ busy: 'Switching…' });

    for (const b of footerButtons()) {
      expect(b.disabled).toBe(true);
    }
    expect(host.querySelector('.mini-spinner')).toBeTruthy();
    expect(host.querySelector('.publish-progress')?.textContent).toContain('Switching…');
  });
});
