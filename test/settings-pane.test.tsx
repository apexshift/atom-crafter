// @vitest-environment jsdom
// Settings tab Props | Content toggle (#261 Variant E).
// Seam: SettingsPane props. ComponentPropertiesPanel IO is injected.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import SettingsPane from '../src/panels/SettingsPane.tsx';
import type { ComponentProperties } from '../shared/componentProperties.ts';

const PROJECT = '/proj';
const FILE = '/proj/src/components/Button.astro';

function data(): ComponentProperties {
  return {
    props: [
      { name: 'title', type: 'string', optional: false, readonly: false, editing: 'editable' },
    ],
    frontmatter: 'interface Props {\n  title: string;\n}',
    advanced: false,
  };
}

describe('SettingsPane — Props | Content', () => {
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

  async function mount(props: {
    propsFile: string | null;
    authoring?: boolean;
  }) {
    const readProperties = vi.fn(async () => data());
    const readSource = vi.fn(async () => '---\n---\n');
    await act(async () => {
      root.render(
        React.createElement(SettingsPane, {
          propsFile: props.propsFile,
          projectPath: PROJECT,
          authoring: !!props.authoring,
          fileLabel: 'Button.astro',
          contentLabel: '<Button>',
          readProperties,
          readSource,
          editProperties: vi.fn(async () => ({ ok: true as const, value: data() })),
          renameProperty: vi.fn(async () => ({ ok: true as const, value: data() })),
          onFilesChanged: () => () => {},
          children: React.createElement('div', { className: 'instance-values' }, 'Instance values'),
        })
      );
    });
    return { readProperties };
  }

  function pressed(label: string) {
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === label);
    return button?.getAttribute('aria-pressed') === 'true';
  }

  test('a plain element has no toggle and shows the instance panel', async () => {
    const { readProperties } = await mount({ propsFile: null });
    expect(host.querySelector('.settings-mode')).toBeNull();
    expect(host.querySelector('.instance-values')?.textContent).toBe('Instance values');
    expect(readProperties).not.toHaveBeenCalled();
  });

  test('a selected component starts on Content and can switch to its definitions', async () => {
    const { readProperties } = await mount({ propsFile: FILE });
    expect(pressed('Content')).toBe(true);
    expect(pressed('Props')).toBe(false);
    expect(host.querySelector('.settings-mode-name')?.textContent).toBe('<Button>');
    expect(host.textContent).toContain('Set the values passed to this component');
    expect(host.querySelector('.instance-values')).not.toBeNull();
    expect(readProperties).not.toHaveBeenCalled();

    const propsBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Props')!;
    await act(async () => {
      propsBtn.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(pressed('Props')).toBe(true);
    expect(host.querySelector('.settings-mode-name')?.textContent).toBe('Button.astro');
    expect(host.textContent).toContain("Define the props this component accepts");
    expect(host.querySelector('.instance-values')).toBeNull();
    expect(readProperties).toHaveBeenCalledWith(PROJECT, FILE);
    expect(host.textContent).toContain('title');

    const contentBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Content')!;
    await act(async () => {
      contentBtn.click();
    });
    expect(host.querySelector('.instance-values')).not.toBeNull();
    expect(host.textContent).not.toContain('title');
  });

  test('opening a component file starts on Props', async () => {
    const { readProperties } = await mount({ propsFile: FILE, authoring: true });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(pressed('Props')).toBe(true);
    expect(host.querySelector('.instance-values')).toBeNull();
    expect(readProperties).toHaveBeenCalledWith(PROJECT, FILE);
  });
});
