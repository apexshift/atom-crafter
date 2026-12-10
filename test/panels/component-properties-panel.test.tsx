// @vitest-environment jsdom
// ComponentPropertiesPanel — renderer panel: list, editor, drag-to-reorder,
// external refresh, conflict handling, and advanced-mode degrade (#273).
//
// Seam: ComponentPropertiesPanel's props. IO (readProperties/readSource/
// editProperties/onFilesChanged) is injected, so these tests never touch
// window.atom.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import ComponentPropertiesPanel from '../../electron-renderer/features/props/ComponentPropertiesPanel.tsx';
import type { EditProperties, RenameProperty } from '../../electron-renderer/features/props/useComponentProperties.ts';
import type { ComponentProperties } from '../../shared/componentProperties.ts';
import type { AppError, Result } from '../../shared/result.ts';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

const PROJECT = '/proj';
const FILE = '/proj/src/components/Button.astro';
const SOURCE = '---\ninterface Props {\n  title: string;\n  disabled?: boolean;\n}\n---\n<h1>{title}</h1>';

function baseProps(): ComponentProperties {
  return {
    props: [
      { name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' },
      { name: 'disabled', type: 'boolean', optional: true, readonly: false, editing: 'editable' },
    ],
    frontmatter: 'interface Props {\n  title: string;\n  disabled?: boolean;\n}',
    advanced: false,
  };
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('ComponentPropertiesPanel', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal('bridge', { platform: 'darwin' });
    usePanelStore.setState({ manager: { view: 'props-schema' }, inspector: { view: null } });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    host.remove();
    vi.unstubAllGlobals();
  });

  type MountOpts = {
    data?: ComponentProperties;
    editProperties?: Mock<EditProperties>;
    renameProperty?: Mock<RenameProperty>;
  };

  async function mount(opts: MountOpts = {}) {
    const data = opts.data ?? baseProps();
    const readProperties = vi.fn(async () => data);
    const readSource = vi.fn(async () => SOURCE);
    const editProperties =
      opts.editProperties ??
      vi.fn<EditProperties>(async () => ({ ok: true, value: data }));
    const renameProperty =
      opts.renameProperty ??
      vi.fn<RenameProperty>(async () => ({ ok: true, value: data }));
    const listeners: Array<(files: string[]) => void> = [];
    const onFilesChanged = (cb: (files: string[]) => void) => {
      listeners.push(cb);
      return () => {};
    };

    await act(async () => {
      root.render(
        React.createElement(
          Panel,
          { name: 'manager', available: true },
          React.createElement(
            Panel.View,
            { id: 'props-schema', title: React.createElement('h2', null, 'Component Props') },
            React.createElement(ComponentPropertiesPanel, {
              projectPath: PROJECT,
              file: FILE,
              readProperties,
              readSource,
              editProperties,
              renameProperty,
              onFilesChanged,
            }),
          ),
        ),
      );
    });
    await act(async () => {
      await settle(0);
    });

    return { readProperties, readSource, editProperties, renameProperty, listeners };
  }

  function rows() {
    return [...host.querySelectorAll<HTMLLIElement>('.prop-row')];
  }

  function rowNames() {
    return rows().map((r) => r.querySelector('.prop-row-name')?.textContent);
  }

  test('renders a row per prop with type icon, name, required marker, drag handle, and delete button', async () => {
    await mount();
    const list = rows();
    expect(list).toHaveLength(2);

    const title = list[0];
    expect(title.querySelector('.prop-row-name')?.textContent).toBe('title');
    expect(title.querySelector('.prop-row-required')?.textContent).toBe('*'); // required
    expect(title.querySelector('.prop-grip')).toBeTruthy();
    expect(title.querySelector('.prop-row-type-icon')).toBeTruthy();
    expect(title.querySelector('.prop-row-delete')).toBeTruthy();

    const disabled = list[1];
    expect(disabled.querySelector('.prop-row-required')?.textContent).toBe(''); // optional
  });

  test('panel heading is Component Props (#399)', async () => {
    await mount();
    expect(host.querySelector('.panel__head')?.textContent).toMatch(/Component Props/);
    // Legend is not shown in the list view — it lives inside the editor.
    expect(host.querySelector('.prop-legend')).toBeFalsy();
  });

  test('type legend is toggled via the help icon in the type field (#399)', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    // Legend is hidden by default in the editor.
    expect(host.querySelector('.prop-legend')).toBeFalsy();
    // Click the help icon next to the Type label to show the legend.
    const legendToggle = host.querySelector<HTMLButtonElement>(
      '.prop-type-actions button[aria-label="Type legend"]',
    )!;
    expect(legendToggle).toBeTruthy();
    await act(async () => {
      legendToggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const legend = host.querySelector('.prop-legend');
    expect(legend).toBeTruthy();
    expect(host.querySelector('.prop-legend-title')?.textContent).toMatch(/Type legend/);
    // Full curated catalogue entries are present.
    expect(legend?.textContent).toMatch(/string/);
    expect(legend?.textContent).toMatch(/Options \(union\)/);
    expect(legend?.textContent).toMatch(/Promise/);
    expect(legend?.textContent).toMatch(/any/);
    // Clicking again dismisses it.
    await act(async () => {
      legendToggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-legend')).toBeFalsy();
  });

  test('clicking a row opens PropertyEditor pre-filled with its current values', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    expect(nameInput.value).toBe('title');
    // Catalogue types open in dropdown mode — trigger shows the current type.
    expect(host.querySelector('.prop-type-field .u-select-label')?.textContent).toBe('string');
    const requiredCheckbox = host.querySelector<HTMLInputElement>('.prop-check-row input')!;
    expect(requiredCheckbox.checked).toBe(true);
  });

  test('"Add property" opens PropertyEditor with an empty default', async () => {
    await mount();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.panel__head button')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    expect(nameInput.value).toBe('');
    expect(host.querySelector('.prop-type-field .u-select-label')?.textContent).toBe('string');
  });

  test('saving a valid edit fires editComponentProperties and updates the list in place', async () => {
    const updated: ComponentProperties = {
      ...baseProps(),
      props: [
        { name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable', description: 'Heading text' },
        { name: 'disabled', type: 'boolean', optional: true, readonly: false, editing: 'editable' },
      ],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({ ok: true, value: updated }));
    await mount({ editProperties });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const tooltip = host.querySelector<HTMLTextAreaElement>('.prop-editor textarea')!;
    await act(async () => {
      setValue(tooltip, 'Heading text');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'title', description: 'Heading text' })
    );
    expect(rowNames()).toEqual(['title', 'disabled']);
    // The editor closes back to the list after a successful save.
    expect(host.querySelector('.prop-editor')).toBeFalsy();
  });

  test('editing an existing prop’s Name field and saving asks for confirmation before renaming (#274)', async () => {
    const { renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    expect(nameInput.disabled).toBe(false);

    await act(async () => {
      setValue(nameInput, 'heading');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    // The project-wide rename hasn't fired yet — it's a confirmation step.
    expect(renameProperty).not.toHaveBeenCalled();
    expect(host.querySelector('.prop-note')?.textContent).toMatch(/title.*heading/);

    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(renameProperty).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { from: 'title', to: 'heading' });
  });

  test('canceling the rename confirmation leaves the prop untouched', async () => {
    const { renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    await act(async () => {
      setValue(nameInput, 'heading');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .ghost')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    expect(renameProperty).not.toHaveBeenCalled();
    // Back on the editor form, not the confirmation.
    expect(host.querySelector('.prop-editor input')).toBeTruthy();
  });

  test('saving without changing the name still fires the single-file save, not a rename', async () => {
    const { editProperties, renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(renameProperty).not.toHaveBeenCalled();
    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'title' })
    );
  });

  test('rename refusal surfaces as an actionable panel alert and keeps the draft open (#397)', async () => {
    const renameProperty = vi.fn<RenameProperty>(async () => ({
      ok: false,
      error: {
        code: 'spread',
        message:
          'An instance uses a dynamic prop spread. Make its props explicit before renaming this prop.',
      },
    }));
    await mount({ renameProperty });
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      setValue(host.querySelector<HTMLInputElement>('.prop-editor input')!, 'heading');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      host.querySelectorAll<HTMLButtonElement>('.prop-editor-actions .primary')[0].dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(renameProperty).toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/dynamic prop spread/i);
    // Draft stays open so the author can adjust and retry.
    expect(host.querySelector('.prop-editor')).toBeTruthy();
  });

  test('rename conflict surfaces the disk message as a panel alert (#397)', async () => {
    const renameProperty = vi.fn<RenameProperty>(async () => ({
      ok: false,
      error: {
        code: 'conflict',
        message: 'This component changed on disk. Reload before saving.',
      },
    }));
    await mount({ renameProperty });
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      setValue(host.querySelector<HTMLInputElement>('.prop-editor input')!, 'heading');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      host.querySelectorAll<HTMLButtonElement>('.prop-editor-actions .primary')[0].dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/changed on disk/i);
  });

  test('renaming while other fields are also edited saves them first, under the old name, then renames', async () => {
    const { editProperties, renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    const tooltip = host.querySelector<HTMLTextAreaElement>('.prop-editor textarea')!;
    await act(async () => {
      setValue(nameInput, 'heading');
      setValue(tooltip, 'Heading text');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    // The description change is saved under the original name first — never
    // silently dropped in favour of the rename.
    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'title', description: 'Heading text' })
    );
    expect(renameProperty).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { from: 'title', to: 'heading' });
    // The save ran before the rename, not after.
    const saveOrder = editProperties.mock.invocationCallOrder[0];
    const renameOrder = renameProperty.mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(renameOrder);
  });

  test('saving a new prop appends it to the list', async () => {
    const updated: ComponentProperties = {
      ...baseProps(),
      props: [...baseProps().props, { name: 'count', type: 'number', optional: true, readonly: false, editing: 'editable' }],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({ ok: true, value: updated }));
    await mount({ editProperties });

    await act(async () => {
      host.querySelector<HTMLButtonElement>('.panel__head button')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    await act(async () => {
      setValue(nameInput, 'count');
    });
    // Pick number from the searchable type catalogue.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-type-field .u-select-button')!.click();
    });
    const search = document.querySelector<HTMLInputElement>('.u-select-search-input')!;
    await act(async () => {
      setValue(search, 'number');
    });
    await act(async () => {
      document.querySelector<HTMLElement>('.u-select-option')!.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'count', type: 'number' })
    );
    expect(rowNames()).toEqual(['title', 'disabled', 'count']);
  });

  test('the delete button fires a remove change and refuses (inline error) when the prop is in use', async () => {
    const editProperties = vi.fn(
      async (): Promise<Result<ComponentProperties, AppError>> => ({
        ok: false,
        error: { code: 'in-use', message: 'This property is still referenced. Remove its component usages before deleting it.' },
      })
    );
    await mount({ editProperties });

    await act(async () => {
      rows()[0].querySelector('.prop-row-delete')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { kind: 'remove', name: 'title' });
    expect(host.querySelector('.prop-error')?.textContent).toMatch(/still referenced/);
    // Refused — the row is still there.
    expect(rowNames()).toEqual(['title', 'disabled']);
  });

  test('drag-to-reorder fires an order change and reorders the list', async () => {
    const updated: ComponentProperties = {
      ...baseProps(),
      props: [baseProps().props[1], baseProps().props[0]],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({ ok: true, value: updated }));
    await mount({ editProperties });

    const [first, second] = rows();
    const box = (node: HTMLElement, top: number) => {
      node.getBoundingClientRect = () => { const r: DOMRect = { x: 0, y: top, width: 200, height: 24, left: 0, top, right: 200, bottom: top + 24, toJSON: () => ({}) }; return r; };
    };
    box(first, 0);
    box(second, 24);

    await act(async () => {
      first.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientY: 4 }));
      await settle(5);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientY: 40 }));
      await settle(5);
    });
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientY: 40 }));
      await settle(5);
    });

    expect(editProperties).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { kind: 'order', names: ['disabled', 'title'] });
    expect(rowNames()).toEqual(['disabled', 'title']);
  });

  test('ArrowDown / ArrowUp on the grip reorder with the same gap semantics as drag (#397)', async () => {
    const swapped: ComponentProperties = {
      ...baseProps(),
      props: [baseProps().props[1], baseProps().props[0]],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
      ok: true,
      value: swapped,
    }));
    await mount({ editProperties });

    const titleGrip = host.querySelector<HTMLButtonElement>('[aria-label="Reorder title"]')!;
    expect(titleGrip).toBeTruthy();
    expect(titleGrip.getAttribute('title')).toMatch(/arrow keys/i);

    await act(async () => {
      titleGrip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await settle(0);
    });
    expect(editProperties).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, {
      kind: 'order',
      names: ['disabled', 'title'],
    });
    expect(rowNames()).toEqual(['disabled', 'title']);

    editProperties.mockClear();
    editProperties.mockImplementation(async () => ({
      ok: true,
      value: baseProps(),
    }));
    const titleGripAfter = host.querySelector<HTMLButtonElement>('[aria-label="Reorder title"]')!;
    await act(async () => {
      titleGripAfter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      await settle(0);
    });
    expect(editProperties).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, {
      kind: 'order',
      names: ['title', 'disabled'],
    });
    expect(rowNames()).toEqual(['title', 'disabled']);
  });

  test('grip Arrow keys are inert when reorder is disabled (#397)', async () => {
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
      ok: true,
      value: baseProps(),
    }));
    await mount({
      data: { ...baseProps(), advanced: true },
      editProperties,
    });

    const grip = host.querySelector<HTMLButtonElement>('[aria-label="Reorder title"]')!;
    expect(grip.disabled).toBe(true);
    await act(async () => {
      grip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      await settle(0);
    });
    expect(editProperties).not.toHaveBeenCalled();
  });

  test('an external file change refreshes the panel without a reload', async () => {
    const first = baseProps();
    const second: ComponentProperties = {
      ...first,
      props: [...first.props, { name: 'variant', type: 'string', optional: true, readonly: false, editing: 'editable' }],
    };
    let call = 0;
    const readProperties = vi.fn(async () => (call++ === 0 ? first : second));
    const readSource = vi.fn(async () => SOURCE);
    const editProperties = vi.fn();
    const listeners: Array<(files: string[]) => void> = [];
    const onFilesChanged = (cb: (files: string[]) => void) => {
      listeners.push(cb);
      return () => {};
    };

    await act(async () => {
      root.render(
        React.createElement(ComponentPropertiesPanel, {
          projectPath: PROJECT,
          file: FILE,
          readProperties,
          readSource,
          editProperties,
          onFilesChanged,
        })
      );
    });
    await act(async () => {
      await settle(0);
    });
    expect(rowNames()).toEqual(['title', 'disabled']);

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await settle(0);
    });

    expect(rowNames()).toEqual(['title', 'disabled', 'variant']);
  });

  test('external source change discards an open settings draft; unchanged source keeps it (#397)', async () => {
    const first = baseProps();
    const second: ComponentProperties = {
      ...first,
      props: [
        { name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable', description: 'from disk' },
        first.props[1],
      ],
    };
    let propsCall = 0;
    let sourceCall = 0;
    const readProperties = vi.fn(async () => (propsCall++ === 0 ? first : second));
    const readSource = vi.fn(async () => (sourceCall++ === 0 ? SOURCE : `${SOURCE}\n<!-- external -->`));
    const listeners: Array<(files: string[]) => void> = [];
    const onFilesChanged = (cb: (files: string[]) => void) => {
      listeners.push(cb);
      return () => {};
    };

    const editProperties = vi.fn<EditProperties>(async () => ({ ok: true as const, value: first }));
    const renameProperty = vi.fn<RenameProperty>(async () => ({ ok: true as const, value: first }));

    await act(async () => {
      root.render(
        React.createElement(ComponentPropertiesPanel, {
          projectPath: PROJECT,
          file: FILE,
          readProperties,
          readSource,
          editProperties,
          renameProperty,
          onFilesChanged,
        })
      );
    });
    await act(async () => {
      await settle(0);
    });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();

    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await settle(0);
    });
    expect(host.querySelector('.prop-editor')).toBeFalsy();
    expect(rowNames()).toEqual(['title', 'disabled']);

    // Re-open, then notify with the same source — draft stays.
    readProperties.mockImplementation(async () => second);
    readSource.mockImplementation(async () => `${SOURCE}\n<!-- external -->`);
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();
    await act(async () => {
      listeners.forEach((cb) => cb([FILE]));
      await settle(0);
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();
  });

  test('a conflict error shows an inline message and refreshes the data', async () => {
    const refreshed: ComponentProperties = {
      ...baseProps(),
      props: [{ name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' }],
    };
    let readCall = 0;
    const readProperties = vi.fn(async () => (readCall++ === 0 ? baseProps() : refreshed));
    const editProperties = vi.fn(
      async (): Promise<Result<ComponentProperties, AppError>> => ({
        ok: false,
        error: { code: 'conflict', message: 'This component changed on disk. Reload before saving.' },
      })
    );
    const readSource = vi.fn(async () => SOURCE);
    const listeners: Array<(files: string[]) => void> = [];
    const onFilesChanged = (cb: (files: string[]) => void) => {
      listeners.push(cb);
      return () => {};
    };

    await act(async () => {
      root.render(
        React.createElement(ComponentPropertiesPanel, {
          projectPath: PROJECT,
          file: FILE,
          readProperties,
          readSource,
          editProperties,
          onFilesChanged,
        })
      );
    });
    await act(async () => {
      await settle(0);
    });

    await act(async () => {
      rows()[0].querySelector('.prop-row-delete')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(0);
    });

    expect(host.querySelector('.prop-error')?.textContent).toMatch(/changed on disk/);
    expect(readProperties).toHaveBeenCalledTimes(2);
    expect(rowNames()).toEqual(['title']);
  });

  test('advanced mode: add/reorder are disabled; restricted props still open read-only settings (#396)', async () => {
    const advanced: ComponentProperties = {
      props: [{ name: 'title', type: 'string', optional: false, readonly: false, editing: 'restricted' }],
      frontmatter: '',
      advanced: true,
    };
    await mount({ data: advanced });

    expect(host.querySelector('.prop-note')).toBeTruthy();
    const add = host.querySelector<HTMLButtonElement>('.panel__head button')!;
    expect(add.disabled).toBe(true);
    expect(add.getAttribute('title')).toMatch(/combined type in source/i);
    expect(rows()[0].querySelector<HTMLButtonElement>('.prop-row-delete')!.disabled).toBe(true);
    expect(rows()[0].querySelector('.prop-grip')?.getAttribute('title')).toMatch(
      /Add or reorder declarations in this combined type in source/
    );

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();
    expect(host.querySelector('.prop-editor [aria-label="Component TypeScript source"]')).toBeFalsy();
    expect(host.querySelector('.prop-note')?.textContent).toMatch(/Edit this prop/);
    const fields = [
      ...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.prop-editor input, .prop-editor textarea'),
    ];
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.every((field) => field.disabled || field.readOnly)).toBe(true);
    expect(host.querySelector('.prop-editor-actions .primary')).toBeFalsy();
    expect(host.querySelector('.prop-editor-actions .danger')).toBeFalsy();
  });

  test('Readonly is an editable checkbox that round-trips on save', async () => {
    const data: ComponentProperties = {
      ...baseProps(),
      props: [{ name: 'id', type: 'string', optional: false, readonly: false, editing: 'editable' }],
    };
    const updated: ComponentProperties = {
      ...data,
      props: [{ name: 'id', type: 'string', optional: false, readonly: true, editing: 'editable' }],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
      ok: true,
      value: updated,
    }));
    await mount({ data, editProperties });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const readonlyBox = [...host.querySelectorAll<HTMLInputElement>('.prop-check-row input')].find(
      (input) => input.parentElement?.textContent?.includes('Readonly')
    )!;
    expect(readonlyBox.checked).toBe(false);
    expect(readonlyBox.disabled).toBe(false);

    await act(async () => {
      readonlyBox.click();
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'id', readonly: true })
    );
  });

  // ── Type catalogue, braces toggle, literal-union Options (#394) ─────────

  test('type field offers a searchable curated catalogue', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-type-field .u-select-button')!.click();
    });
    const search = document.querySelector<HTMLInputElement>('.u-select-search-input')!;
    expect(search.placeholder).toBe('Search types…');

    await act(async () => {
      setValue(search, 'boolean');
    });
    const options = [...document.querySelectorAll('.u-select-option')];
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toMatch(/boolean/);

    await act(async () => {
      options[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-type-field .u-select-label')?.textContent).toBe('boolean');
  });

  test('braces toggle switches between catalogue and free type expression; custom types open in expression mode', async () => {
    await mount({
      data: {
        ...baseProps(),
        props: [
          { name: 'theme', type: 'typeof designTheme', optional: true, readonly: false, editing: 'editable' },
        ],
      },
    });
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // Unsupported/custom types open directly in expression mode.
    const expr = host.querySelector<HTMLInputElement>('input[aria-label="Type expression"]')!;
    expect(expr.value).toBe('typeof designTheme');
    expect(host.querySelector('[aria-label="Use the type dropdown"]')?.getAttribute('aria-pressed')).toBe('true');

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Use the type dropdown"]')!.click();
    });
    expect(host.querySelector('.prop-type-field .u-select-label')?.textContent).toMatch(/typeof designTheme/);
    expect(host.querySelector('input[aria-label="Type expression"]')).toBeFalsy();

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Write a type expression"]')!.click();
    });
    expect(host.querySelector<HTMLInputElement>('input[aria-label="Type expression"]')!.value).toBe(
      'typeof designTheme'
    );
  });

  test('literal-union types expose Options list UX; last option cannot be removed', async () => {
    await mount({
      data: {
        ...baseProps(),
        props: [
          {
            name: 'variant',
            type: '"primary" | "ghost"',
            optional: true,
            readonly: false,
            editing: 'editable',
            defaultValue: '"primary"',
          },
        ],
      },
    });
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const options = host.querySelector('.prop-options')!;
    expect(options).toBeTruthy();
    const labels = [...options.querySelectorAll('.list-field-text')].map((el) => el.textContent);
    expect(labels).toEqual(['primary', 'ghost']);

    // Add a third option.
    await act(async () => {
      options.querySelector<HTMLButtonElement>('.list-field-add')!.click();
    });
    const addInput = document.querySelector<HTMLInputElement>('.list-item-field input')!;
    await act(async () => {
      setValue(addInput, 'outline');
      addInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect([...options.querySelectorAll('.list-field-text')].map((el) => el.textContent)).toEqual([
      'primary',
      'ghost',
      'outline',
    ]);

    // Remove down to one — last remove stays disabled.
    const removeButtons = () => [...options.querySelectorAll<HTMLButtonElement>('.list-field-remove')];
    await act(async () => {
      removeButtons().at(-1)!.click();
    });
    await act(async () => {
      removeButtons().at(-1)!.click();
    });
    expect([...options.querySelectorAll('.list-field-text')].map((el) => el.textContent)).toEqual(['primary']);
    expect(removeButtons()[0].disabled).toBe(true);
  });

  test('renaming an option that is the current default updates the default with it', async () => {
    await mount({
      data: {
        ...baseProps(),
        props: [
          {
            name: 'variant',
            type: '"primary" | "ghost"',
            optional: true,
            readonly: false,
            editing: 'editable',
            defaultValue: '"primary"',
          },
        ],
      },
    });
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const options = host.querySelector('.prop-options')!;
    await act(async () => {
      options.querySelectorAll<HTMLButtonElement>('.list-field-text')[0].click();
    });
    const input = document.querySelector<HTMLInputElement>('.list-item-field input')!;
    await act(async () => {
      setValue(input, 'solid');
    });
    await act(async () => {
      document.querySelector<HTMLButtonElement>('.list-item-editor [title="Close"]')!.click();
    });

    // Literal-union defaults use the searchable default Select — label tracks the rename.
    expect(host.querySelector('.prop-default .u-select-label')?.textContent).toBe('solid');
  });

  test('option reorder on an existing prop persists via options change without waiting on Save', async () => {
    const ROW = 30;
    const origRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (!this.classList?.contains('list-field-row')) {
        return origRect.call(this);
      }
      const list = [...(this.parentElement?.querySelectorAll('.list-field-row') ?? [])];
      const top = list.indexOf(this) * ROW;
      // eslint-disable-next-line local/no-unvalidated-assertion
      return {
        x: 0,
        y: top,
        width: 200,
        height: ROW,
        left: 0,
        top,
        right: 200,
        bottom: top + ROW,
        toJSON: () => ({}),
      } as DOMRect;
    };

    try {
      const data: ComponentProperties = {
        ...baseProps(),
        props: [
          {
            name: 'variant',
            type: '"primary" | "ghost" | "outline"',
            optional: true,
            readonly: false,
            editing: 'editable',
          },
        ],
      };
      const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
        ok: true,
        value: {
          ...data,
          props: [{ ...data.props[0], type: '"ghost" | "primary" | "outline"' }],
        },
      }));
      await mount({ data, editProperties });

      await act(async () => {
        rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      const optionsRoot = host.querySelector('.prop-options')!;
      const optionRows = () => [...optionsRoot.querySelectorAll<HTMLElement>('.list-field-row')];
      const dt = { effectAllowed: '', setData() {}, getData: () => '' };
      // Drag primary (0) onto the bottom half of ghost (1) → gap 2 → ghost, primary, outline.
      await act(async () => {
        optionRows()[0].dispatchEvent(
          Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: dt })
        );
      });
      await act(async () => {
        const at = optionRows()[1].getBoundingClientRect();
        optionRows()[1].dispatchEvent(
          Object.assign(new Event('dragover', { bubbles: true }), {
            dataTransfer: dt,
            clientY: at.top + ROW - 4,
          })
        );
      });
      await act(async () => {
        optionRows()[1].dispatchEvent(
          Object.assign(new Event('drop', { bubbles: true }), { dataTransfer: dt })
        );
        await settle(0);
      });

      expect(editProperties).toHaveBeenCalledWith(
        PROJECT,
        FILE,
        SOURCE,
        expect.objectContaining({
          kind: 'options',
          name: 'variant',
          options: ['ghost', 'primary', 'outline'],
        })
      );
      // Editor stays open — reorder does not require Save.
      expect(host.querySelector('.prop-editor')).toBeTruthy();
    } finally {
      Element.prototype.getBoundingClientRect = origRect;
    }
  });

  test('failed option reorder restores the prior options in the draft', async () => {
    const ROW = 30;
    const origRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (!this.classList?.contains('list-field-row')) return origRect.call(this);
      const list = [...(this.parentElement?.querySelectorAll('.list-field-row') ?? [])];
      const top = list.indexOf(this) * ROW;
      // eslint-disable-next-line local/no-unvalidated-assertion
      return {
        x: 0, y: top, width: 200, height: ROW, left: 0, top, right: 200, bottom: top + ROW, toJSON: () => ({}),
      } as DOMRect;
    };

    try {
      const data: ComponentProperties = {
        ...baseProps(),
        props: [
          {
            name: 'variant',
            type: '"primary" | "ghost" | "outline"',
            optional: true,
            readonly: false,
            editing: 'editable',
          },
        ],
      };
      const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
        ok: false,
        error: { code: 'conflict', message: 'This component changed on disk. Reload before saving.' },
      }));
      await mount({ data, editProperties });

      await act(async () => {
        rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      const optionsRoot = host.querySelector('.prop-options')!;
      const optionRows = () => [...optionsRoot.querySelectorAll<HTMLElement>('.list-field-row')];
      const labels = () => [...optionsRoot.querySelectorAll('.list-field-text')].map((el) => el.textContent);
      expect(labels()).toEqual(['primary', 'ghost', 'outline']);

      const dt = { effectAllowed: '', setData() {}, getData: () => '' };
      await act(async () => {
        optionRows()[0].dispatchEvent(
          Object.assign(new Event('dragstart', { bubbles: true }), { dataTransfer: dt })
        );
      });
      await act(async () => {
        const at = optionRows()[1].getBoundingClientRect();
        optionRows()[1].dispatchEvent(
          Object.assign(new Event('dragover', { bubbles: true }), {
            dataTransfer: dt,
            clientY: at.top + ROW - 4,
          })
        );
      });
      await act(async () => {
        optionRows()[1].dispatchEvent(
          Object.assign(new Event('drop', { bubbles: true }), { dataTransfer: dt })
        );
        await settle(0);
      });

      expect(editProperties).toHaveBeenCalled();
      // Draft rolls back to the pre-reorder order.
      expect(labels()).toEqual(['primary', 'ghost', 'outline']);
    } finally {
      Element.prototype.getBoundingClientRect = origRect;
    }
  });

  // ── Draft chrome, validation, readonly, tooltip, default toggles (#395) ─

  test('opening edit replaces list chrome with a titled Property settings draft and hides +', async () => {
    await mount();
    expect(host.querySelector('.panel__head button')).toBeTruthy();
    expect(rows()).toHaveLength(2);

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(host.querySelector('.prop-editor-title')?.textContent).toMatch(/Property settings/);
    expect(host.querySelector('[aria-label="Close property settings"]')).toBeTruthy();
    expect(host.querySelector('.panel__head button')).toBeFalsy();
    expect(rows()).toHaveLength(0);
    expect(host.querySelector('.prop-list')).toBeFalsy();
  });

  test('Add property opens a New property draft and hides +', async () => {
    await mount();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.panel__head button')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    expect(host.querySelector('.prop-editor-title')?.textContent).toMatch(/New property/);
    expect(host.querySelector('.panel__head button')).toBeFalsy();
    expect(host.querySelector('.prop-list')).toBeFalsy();
  });

  test('deleting from the settings draft removes the prop', async () => {
    const updated: ComponentProperties = {
      ...baseProps(),
      props: [{ name: 'disabled', type: 'boolean', optional: true, readonly: false, editing: 'editable' }],
    };
    const editProperties = vi.fn(async (): Promise<Result<ComponentProperties, AppError>> => ({
      ok: true,
      value: updated,
    }));
    await mount({ editProperties });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Delete title"]')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'remove', name: 'title' })
    );
    expect(host.querySelector('.prop-editor')).toBeFalsy();
    expect(rowNames()).toEqual(['disabled']);
  });

  test('invalid identifiers are refused client-side with guidance before IPC', async () => {
    const { editProperties } = await mount();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.panel__head button')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    await act(async () => {
      setValue(nameInput, '1bad');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(
      /Use a name such as title, imageUrl, or isVisible/
    );
    expect(editProperties).not.toHaveBeenCalled();
  });

  test('Tooltip is a multiline description field with author-oriented placeholder', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const tooltip = host.querySelector<HTMLTextAreaElement>('.prop-editor textarea')!;
    expect(tooltip.rows).toBe(5);
    expect(tooltip.placeholder).toBe('Describe how to use this property…');
  });

  test('simple types offer literal vs expression default toggles; expression uses bind surface', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    // string with no default opens in literal mode
    expect(host.querySelector('[aria-label="Default text"]')).toBeTruthy();
    expect(host.querySelector('[aria-label="Write a default expression"]')?.getAttribute('aria-pressed')).toBe(
      'false'
    );

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Write a default expression"]')!.click();
    });
    expect(host.querySelector('.prop-expression-binding')).toBeTruthy();
    expect(host.querySelector('[aria-label="Insert data"]')).toBeTruthy();
    expect(host.querySelector('[aria-label="Use the default value control"]')?.getAttribute('aria-pressed')).toBe(
      'true'
    );
  });

  test('non-literal defaults open in expression mode; boolean literals use a searchable default dropdown', async () => {
    await mount({
      data: {
        ...baseProps(),
        props: [
          {
            name: 'count',
            type: 'number',
            optional: true,
            readonly: false,
            editing: 'editable',
            defaultValue: 'items.length',
          },
          {
            name: 'disabled',
            type: 'boolean',
            optional: true,
            readonly: false,
            editing: 'editable',
            defaultValue: 'false',
          },
        ],
      },
    });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-expression-binding')).toBeTruthy();
    expect(host.querySelector('[aria-label="Use the default value control"]')?.getAttribute('aria-pressed')).toBe(
      'true'
    );

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[aria-label="Close property settings"]')!.click();
    });
    await act(async () => {
      rows()[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-default .u-select-button')).toBeTruthy();
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-default .u-select-button')!.click();
    });
    expect(document.querySelector('.u-select-search-input')?.getAttribute('placeholder')).toBe(
      'Search defaults…'
    );
  });

  test('empty list explains that adding a prop defines instance customization (#396)', async () => {
    await mount({
      data: { props: [], frontmatter: '', advanced: false },
    });
    expect(host.querySelector('.prop-empty')?.textContent).toMatch(
      /No props yet\. Add a prop to define what each instance can customize\./
    );
    expect(host.querySelector<HTMLButtonElement>('.panel__head button')!.disabled).toBe(false);
  });

  test('advanced empty: add stays disabled with source-oriented title (#396)', async () => {
    await mount({
      data: { props: [], frontmatter: '', advanced: true },
    });
    expect(host.querySelector('.prop-note')).toBeTruthy();
    expect(host.querySelector('.prop-empty')?.textContent).toMatch(/No props yet/);
    const add = host.querySelector<HTMLButtonElement>('.panel__head button')!;
    expect(add.disabled).toBe(true);
    expect(add.getAttribute('title')).toMatch(/combined type in source/i);
  });

  test('load error shows an alert message (#396)', async () => {
    const readProperties = vi.fn(async () => {
      throw new Error('File missing');
    });
    const readSource = vi.fn(async () => SOURCE);

    await act(async () => {
      root.render(
        React.createElement(ComponentPropertiesPanel, {
          projectPath: PROJECT,
          file: FILE,
          readProperties,
          readSource,
          editProperties: vi.fn<EditProperties>(async () => ({ ok: true, value: baseProps() })),
          renameProperty: vi.fn<RenameProperty>(async () => ({ ok: true, value: baseProps() })),
          onFilesChanged: () => () => {},
        })
      );
    });
    await act(async () => {
      await settle(0);
    });

    const error = host.querySelector('.panel-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toMatch(/File missing|Could not read/);
  });

  test('loading state shows a loading message (#396)', async () => {
    let resolveRead: (value: ComponentProperties) => void = () => {};
    const readProperties = vi.fn(
      () =>
        new Promise<ComponentProperties>((resolve) => {
          resolveRead = resolve;
        })
    );
    const readSource = vi.fn(async () => SOURCE);
    const listeners: Array<(files: string[]) => void> = [];

    await act(async () => {
      root.render(
        React.createElement(ComponentPropertiesPanel, {
          projectPath: PROJECT,
          file: FILE,
          readProperties,
          readSource,
          editProperties: vi.fn<EditProperties>(async () => ({ ok: true, value: baseProps() })),
          renameProperty: vi.fn<RenameProperty>(async () => ({ ok: true, value: baseProps() })),
          onFilesChanged: (cb: (files: string[]) => void) => {
            listeners.push(cb);
            return () => {};
          },
        })
      );
    });

    expect(host.querySelector('.panel-loading')?.textContent).toMatch(/Loading props/);

    await act(async () => {
      resolveRead(baseProps());
      await settle(0);
    });
    expect(host.querySelector('.panel-loading')).toBeFalsy();
    expect(rowNames()).toEqual(['title', 'disabled']);
  });

  test('restricted props open read-only settings with reason copy and never a TS source editor (#396)', async () => {
    const data: ComponentProperties = {
      props: [
        {
          name: 'theme',
          type: 'Theme',
          optional: true,
          readonly: false,
          editing: 'restricted',
          editingReason: 'This prop is inherited or imported. Edit its declaration in source.',
        },
      ],
      frontmatter: '',
      advanced: false,
    };
    const editProperties = vi.fn<EditProperties>(async () => ({ ok: true, value: data }));
    await mount({ data, editProperties });

    expect(rows()[0].querySelector<HTMLButtonElement>('.prop-row-delete')!.disabled).toBe(true);

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(host.querySelector('.prop-editor-title')?.textContent).toMatch(/Property settings/);
    expect(host.querySelector('[aria-label="Component TypeScript source"]')).toBeFalsy();
    expect(host.querySelector('.prop-note')?.textContent).toMatch(/inherited or imported/);
    const fields = [
      ...host.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('.prop-editor input, .prop-editor textarea'),
    ];
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.every((field) => field.disabled || field.readOnly)).toBe(true);
    expect(host.querySelector('.prop-editor-actions .primary')).toBeFalsy();
    expect(editProperties).not.toHaveBeenCalled();
  });

  test('outside mousedown and canvas postMessage dismiss property settings; saving blocks dismiss (#397)', async () => {
    let resolveEdit!: (r: Result<ComponentProperties, AppError>) => void;
    const editProperties = vi.fn(
      () =>
        new Promise<Result<ComponentProperties, AppError>>((resolve) => {
          resolveEdit = resolve;
        })
    );
    await mount({ editProperties });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();

    // Nested chrome inside the editor must not dismiss it.
    await act(async () => {
      host.querySelector('.prop-editor')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();

    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeFalsy();

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', { data: { type: 'atom:click-node', path: '0' } })
      );
    });
    expect(host.querySelector('.prop-editor')).toBeFalsy();

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', { data: { type: 'atom:open-node', path: '0' } })
      );
    });
    expect(host.querySelector('.prop-editor')).toBeFalsy();

    // While a save is in flight, dismiss listeners stand down.
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      setValue(host.querySelector<HTMLTextAreaElement>('.prop-editor textarea')!, 'Busy save');
    });
    let saveClick!: Promise<void>;
    await act(async () => {
      saveClick = Promise.resolve(
        host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.click()
      );
      await settle(0);
    });
    expect(host.querySelector('[role="status"]')?.textContent).toMatch(/Saving props/i);
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });
    expect(host.querySelector('.prop-editor')).toBeTruthy();

    await act(async () => {
      resolveEdit({ ok: true, value: baseProps() });
      await saveClick;
      await settle(0);
    });
  });

  test('override props keep non-name fields editable, lock rename/delete, and show reason help (#396)', async () => {
    const data: ComponentProperties = {
      props: [
        {
          name: 'class',
          type: 'string',
          optional: true,
          readonly: false,
          editing: 'override',
          editingReason: 'This HTML attribute will be declared locally when you save it.',
          description: 'CSS class',
        },
        { name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' },
      ],
      frontmatter: '',
      advanced: false,
    };
    const updated: ComponentProperties = {
      ...data,
      props: [
        { ...data.props[0], description: 'Class names' },
        data.props[1],
      ],
    };
    const editProperties = vi.fn<EditProperties>(async () => ({ ok: true, value: updated }));
    await mount({ data, editProperties });

    expect(rows()[0].querySelector<HTMLButtonElement>('.prop-row-delete')!.disabled).toBe(true);
    expect(rows()[0].querySelector('.prop-row-delete')?.getAttribute('title')).toMatch(
      /Inherited HTML attributes cannot be deleted/
    );
    expect(rows()[1].querySelector<HTMLButtonElement>('.prop-row-delete')!.disabled).toBe(false);

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(host.querySelector('.prop-note')?.textContent).toMatch(/declared locally/);
    const nameInput = host.querySelector<HTMLInputElement>('.prop-editor input')!;
    expect(nameInput.disabled).toBe(true);
    expect(nameInput.getAttribute('title')).toMatch(/cannot be renamed/i);
    expect(host.querySelector('.prop-editor-actions .danger')).toBeFalsy();

    const tooltip = host.querySelector<HTMLTextAreaElement>('.prop-editor textarea')!;
    expect(tooltip.disabled).toBe(false);
    await act(async () => {
      setValue(tooltip, 'Class names');
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.prop-editor-actions .primary')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(
      PROJECT,
      FILE,
      SOURCE,
      expect.objectContaining({ kind: 'save', name: 'class', description: 'Class names' })
    );
  });
});
