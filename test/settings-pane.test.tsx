// @vitest-environment jsdom
// Settings is instance props + Content only (#393). Prop schema lives on the
// left Prop Schema rail. Seam: SettingsPane props.

import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import SettingsPane from '../src/panels/SettingsPane.tsx';

describe('SettingsPane — instance-only Settings (#393)', () => {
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
    nestedTrail?: { definitionLabel: string; instanceLabel: string } | null;
    onOpenSchema?: () => void;
  } = {}) {
    const onOpenSchema = props.onOpenSchema ?? vi.fn();
    await act(async () => {
      root.render(
        React.createElement(SettingsPane, {
          nestedTrail: props.nestedTrail ?? null,
          onOpenSchema,
          children: React.createElement('div', { className: 'instance-values' }, 'Instance values'),
        }),
      );
    });
    return { onOpenSchema };
  }

  test('always shows the instance panel and never a Props | Content toggle', async () => {
    await mount();
    expect(host.querySelector('.settings-mode-toggle')).toBeNull();
    expect(host.querySelector('.instance-values')?.textContent).toBe('Instance values');
    expect(host.textContent).not.toMatch(/\bProps\b/);
  });

  test('page selection without nested trail has no definition › instance chrome', async () => {
    await mount({ nestedTrail: null });
    expect(host.querySelector('.settings-nested-trail')).toBeNull();
    expect(host.querySelector('.settings-open-schema')).toBeNull();
  });

  test('nested selection while drilled in shows trail and Open schema CTA', async () => {
    const { onOpenSchema } = await mount({
      nestedTrail: {
        definitionLabel: 'Button.astro',
        instanceLabel: 'Icon',
      },
    });

    const trail = host.querySelector('.settings-nested-trail');
    expect(trail?.textContent).toContain('Button.astro');
    expect(trail?.textContent).toContain('Icon');
    expect(trail?.textContent).toMatch(/›/);

    const cta = host.querySelector('button.settings-open-schema');
    expect(cta?.textContent).toMatch(/Open Icon Component Props/i);

    await act(async () => {
      cta!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onOpenSchema).toHaveBeenCalledTimes(1);
  });
});
