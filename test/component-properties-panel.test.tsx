// @vitest-environment jsdom
// ComponentPropertiesPanel — renderer panel: list, editor, drag-to-reorder,
// external refresh, conflict handling, and advanced-mode degrade (#273).
//
// Seam: ComponentPropertiesPanel's props. IO (readProperties/readSource/
// editProperties/onFilesChanged) is injected, so these tests never touch
// window.avb.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi, type Mock } from 'vitest';
import ComponentPropertiesPanel from '../src/panels/ComponentPropertiesPanel.tsx';
import type { EditProperties, RenameProperty } from '../src/panels/useComponentProperties.ts';
import type { ComponentProperties } from '../shared/componentProperties.ts';
import type { AppError, Result } from '../shared/result.ts';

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

function setValue(el: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('ComponentPropertiesPanel', () => {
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

    return { readProperties, readSource, editProperties, renameProperty, listeners };
  }

  function rows() {
    return [...host.querySelectorAll('.cpp_row')] as HTMLLIElement[];
  }

  function rowNames() {
    return rows().map((r) => r.querySelector('.cpp_row-name')?.textContent);
  }

  test('renders a row per prop with type icon, name, required marker, drag handle, and delete button', async () => {
    await mount();
    const list = rows();
    expect(list).toHaveLength(2);

    const title = list[0];
    expect(title.querySelector('.cpp_row-name')?.textContent).toBe('title');
    expect(title.querySelector('.cpp_row-required')?.textContent).toBe('*'); // required
    expect(title.querySelector('.cpp_grip')).toBeTruthy();
    expect(title.querySelector('.cpp_row-type-icon')).toBeTruthy();
    expect(title.querySelector('.cpp_row-delete')).toBeTruthy();

    const disabled = list[1];
    expect(disabled.querySelector('.cpp_row-required')?.textContent).toBe(''); // optional
  });

  test('clicking a row opens PropertyEditor pre-filled with its current values', async () => {
    await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    expect(nameInput.value).toBe('title');
    const typeInput = host.querySelector('.cpp_type-field input') as HTMLInputElement;
    expect(typeInput.value).toBe('string');
    const requiredCheckbox = host.querySelector('.cpp_check-row input') as HTMLInputElement;
    expect(requiredCheckbox.checked).toBe(true);
  });

  test('"Add property" opens PropertyEditor with an empty default', async () => {
    await mount();
    await act(async () => {
      (host.querySelector('.cpp_head button') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    expect(nameInput.value).toBe('');
    const typeInput = host.querySelector('.cpp_type-field input') as HTMLInputElement;
    expect(typeInput.value).toBe('string');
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
    const descriptionInput = host.querySelectorAll('.cpp_editor input')[
      host.querySelectorAll('.cpp_editor input').length - 1
    ] as HTMLInputElement;
    await act(async () => {
      setValue(descriptionInput, 'Heading text');
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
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
    expect(host.querySelector('.cpp_editor')).toBeFalsy();
  });

  test('editing an existing prop’s Name field and saving asks for confirmation before renaming (#274)', async () => {
    const { renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    expect(nameInput.disabled).toBe(false);

    await act(async () => {
      setValue(nameInput, 'heading');
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    // The project-wide rename hasn't fired yet — it's a confirmation step.
    expect(renameProperty).not.toHaveBeenCalled();
    expect(host.querySelector('.cpp_advanced-note')?.textContent).toMatch(/title.*heading/);

    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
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
    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    await act(async () => {
      setValue(nameInput, 'heading');
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .ghost') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });

    expect(renameProperty).not.toHaveBeenCalled();
    // Back on the editor form, not the confirmation.
    expect(host.querySelector('.cpp_editor input')).toBeTruthy();
  });

  test('saving without changing the name still fires the single-file save, not a rename', async () => {
    const { editProperties, renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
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

  test('renaming while other fields are also edited saves them first, under the old name, then renames', async () => {
    const { editProperties, renameProperty } = await mount();
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    const descriptionInput = host.querySelectorAll('.cpp_editor input')[
      host.querySelectorAll('.cpp_editor input').length - 1
    ] as HTMLInputElement;
    await act(async () => {
      setValue(nameInput, 'heading');
      setValue(descriptionInput, 'Heading text');
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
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
      (host.querySelector('.cpp_head button') as HTMLButtonElement).dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    const nameInput = host.querySelector('.cpp_editor input') as HTMLInputElement;
    await act(async () => {
      setValue(nameInput, 'count');
    });
    const typeInput = host.querySelector('.cpp_type-field input') as HTMLInputElement;
    await act(async () => {
      setValue(typeInput, 'number');
    });
    await act(async () => {
      (host.querySelector('.cpp_editor-actions .primary') as HTMLButtonElement).dispatchEvent(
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
      rows()[0].querySelector('.cpp_row-delete')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(0);
    });

    expect(editProperties).toHaveBeenCalledWith(PROJECT, FILE, SOURCE, { kind: 'remove', name: 'title' });
    expect(host.querySelector('.cpp_error')?.textContent).toMatch(/still referenced/);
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
    const box = (node: Element, top: number) => {
      (node as HTMLElement).getBoundingClientRect = () => ({ top, bottom: top + 24, height: 24, left: 0, right: 200, width: 200 }) as DOMRect;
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
      rows()[0].querySelector('.cpp_row-delete')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(0);
    });

    expect(host.querySelector('.cpp_error')?.textContent).toMatch(/changed on disk/);
    expect(readProperties).toHaveBeenCalledTimes(2);
    expect(rowNames()).toEqual(['title']);
  });

  test('advanced mode: the list is read-only and add/reorder are disabled', async () => {
    const advanced: ComponentProperties = {
      props: [{ name: 'title', type: 'string', optional: false, readonly: false, editing: 'restricted' }],
      frontmatter: '',
      advanced: true,
    };
    await mount({ data: advanced });

    expect(host.querySelector('.cpp_advanced-note')).toBeTruthy();
    expect((host.querySelector('.cpp_head button') as HTMLButtonElement).disabled).toBe(true);
    expect((rows()[0].querySelector('.cpp_row-delete') as HTMLButtonElement).disabled).toBe(true);

    // Clicking a row in advanced mode does not open an editor to write from.
    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(host.querySelector('.cpp_editor')).toBeFalsy();
  });

  test('a readonly prop opens as view-only — saving it would silently drop the readonly modifier', async () => {
    const data: ComponentProperties = {
      ...baseProps(),
      props: [{ name: 'id', type: 'string', optional: false, readonly: true, editing: 'editable' }],
    };
    const editProperties = vi.fn<EditProperties>();
    await mount({ data, editProperties });

    await act(async () => {
      rows()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(host.querySelector('.cpp_editor')).toBeTruthy();
    for (const field of host.querySelectorAll('.cpp_editor input')) {
      expect((field as HTMLInputElement).disabled).toBe(true);
    }
    expect(host.querySelector('.cpp_editor-actions .primary')).toBeFalsy(); // no Save button
    expect(editProperties).not.toHaveBeenCalled();
  });
});
