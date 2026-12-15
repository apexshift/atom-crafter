// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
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

  test('an element class is a locked first chip that copies its name', async () => {
    const copied: string[] = [];
    const writeText = vi.fn((value: string) => {
      copied.push(value);
      return Promise.resolve();
    });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await show('card ace-8oo2erj1');
    expect(tags()).toEqual(['ace-8oo2erj1', 'card']);
    const locked = host.querySelector('button.class-tag.is-locked');
    if (!(locked instanceof HTMLButtonElement)) throw new Error('locked chip missing');
    expect(locked.getAttribute('aria-label')).toBe('Copy ace-8oo2erj1');
    await act(async () => { locked.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); });
    expect(copied).toEqual(['ace-8oo2erj1']);
    expect(locked.textContent).toBe('Copied ace-8oo2erj1');
    expect(writes).toEqual([]);
  });

  test('adding a class keeps the element class in its place', async () => {
    await show('card ace-8oo2erj1');
    await type('big');
    await press('Enter');
    expect(writes).toEqual(['card ace-8oo2erj1 big']);
  });

  test('adding before a shown class inserts ahead of it', async () => {
    await show('ace-8oo2erj1 card');
    await press('ArrowLeft');
    await type('big');
    await press('Enter');
    expect(writes).toEqual(['ace-8oo2erj1 big card']);
  });

  test('removing the last shown class leaves the element class', async () => {
    await show('card ace-8oo2erj1');
    await press('Backspace');
    expect(writes).toEqual(['ace-8oo2erj1']);
  });

  test('switching a class within its family keeps the element class', async () => {
    await show('ace-8oo2erj1 btn-sm', ['btn-lg']);
    const tag = [...host.querySelectorAll('.class-tag')].find((el) => el.textContent === 'btn-sm');
    if (!(tag instanceof HTMLElement)) throw new Error('tag missing');
    await act(async () => {
      tag.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    const option = [...document.querySelectorAll('.class-family .dd-option')].find((el) => el.textContent === 'btn-lg');
    if (!(option instanceof HTMLElement)) throw new Error('family menu did not offer btn-lg');
    await act(async () => { option.click(); });
    expect(writes.at(-1)).toBe('ace-8oo2erj1 btn-lg');
  });

  test('autocomplete does not offer an element class', async () => {
    await show('card ace-8oo2erj1', ['ace-8oo2erj1', 'atom-k3f9q2', 'atom-hero', 'header']);
    await type('a');
    expect(offered()).toEqual(['atom-hero', 'atom-k3f9q2', 'header']);
  });
});
