// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import ClassInput from '../../electron-renderer/primitives/ui/ClassInput.tsx';

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

describe('ClassInput and element classes', () => {
  let host: HTMLDivElement;
  let root: Root;
  let writes: string[];

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    writes = [];
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
  });

  async function show(value: string, suggestions: string[] = []) {
    await act(async () => {
      root.render(<ClassInput value={value} suggestions={suggestions} onChange={(v) => writes.push(v)} />);
    });
  }

  const field = () => {
    const input = host.querySelector<HTMLInputElement>('.class-input-field');
    if (!input) throw new Error('class field missing');
    return input;
  };
  const tags = () => [...host.querySelectorAll('.class-tag')].map((el) => el.textContent);
  const offered = () => [...document.querySelectorAll('.class-suggest .dd-option-label')].map((el) => el.textContent);

  async function type(value: string) {
    if (!valueSetter) throw new Error('input value setter missing');
    await act(async () => {
      field().focus();
      valueSetter.call(field(), value);
      field().dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function press(key: string) {
    await act(async () => {
      field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
  }

  const locked = () => host.querySelector<HTMLElement>('.class-tag.is-locked');

  test('an element class is the first tag, locked', async () => {
    await show('card ace-k3f9q28b');
    expect(tags()).toEqual(['ace-k3f9q28b', 'card']);
    expect(locked()?.textContent).toBe('ace-k3f9q28b');
  });

  test('Backspace at the start never removes the element class', async () => {
    await show('ace-k3f9q28b card');
    await press('ArrowLeft');
    await press('Backspace');
    await press('Backspace');
    expect(writes).toEqual([]);
    expect(tags()).toEqual(['ace-k3f9q28b', 'card']);
  });

  test('clicking the element class copies it and says so', async () => {
    const copied: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { copied.push(text); } },
    });
    await show('card ace-k3f9q28b');
    await act(async () => { locked()?.click(); });
    expect(copied).toEqual(['ace-k3f9q28b']);
    expect(writes).toEqual([]);
    expect(locked()?.getAttribute('aria-label')).toBe('Copied ace-k3f9q28b');
  });

  test('adding a class keeps the element class in its place', async () => {
    await show('card ace-k3f9q28b');
    await type('big');
    await press('Enter');
    expect(writes).toEqual(['card ace-k3f9q28b big']);
  });

  test('adding before a shown class inserts ahead of it', async () => {
    await show('ace-k3f9q28b card');
    await press('ArrowLeft');
    await type('big');
    await press('Enter');
    expect(writes).toEqual(['ace-k3f9q28b big card']);
  });

  test('removing the last shown class leaves the element class', async () => {
    await show('card ace-k3f9q28b');
    await press('Backspace');
    expect(writes).toEqual(['ace-k3f9q28b']);
  });

  test('switching a class within its family keeps the element class', async () => {
    await show('ace-k3f9q28b btn-sm', ['btn-lg']);
    const tag = host.querySelector('.class-tag:not(.is-locked)');
    if (!tag) throw new Error('tag missing');
    await act(async () => {
      tag.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    const option = [...document.querySelectorAll('.class-family .dd-option')].find((el) => el.textContent === 'btn-lg');
    if (!(option instanceof HTMLElement)) throw new Error('family menu did not offer btn-lg');
    await act(async () => { option.click(); });
    expect(writes.at(-1)).toBe('ace-k3f9q28b btn-lg');
  });

  test('autocomplete does not offer an element class', async () => {
    await show('card ace-k3f9q28b', ['ace-k3f9q28b', 'ace-hero']);
    await type('ace');
    expect(offered()).toEqual(['ace-hero']);
  });
});
