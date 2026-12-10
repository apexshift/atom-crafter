// The variables panel: stylesheets, and what is in them.
// Ported from test/vars-panel.js -- uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import { vi, afterEach } from 'vitest';
import VariablesPanel, { type VarsGroupSelection } from '../../electron-renderer/features/variables/VariablesPanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';

const require = createRequire(fileURLToPath(import.meta.url));
const { install: installTsLoader, restore: restoreTsLoader }: {
  install: () => void;
  restore: () => void;
} = require('../loadElectronTs.cjs');
installTsLoader();
const cssVars = require('../../electron-main/style/cssVars.ts');
restoreTsLoader();
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

function WithPanelView({ children, viewId = 'test' }: { children: React.ReactNode; viewId?: string }) {
  return React.createElement(
    Panel,
    { name: 'manager', available: true },
    React.createElement(Panel.View, { id: viewId }, children),
  );
}

describe('vars-panel -- stylesheets, and what is in them', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test('opening a stylesheet opens its first group', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-vp-'));
    fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'tokens.css'),
      ':root {\n  --blue: #0af;\n  --ink: #111;\n}\n\n.light { --bg: white; }\n.dark { --bg: black; }\n'
    );
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'other.css'), '.card { --lift: 2px; --shade: 4px; }\n');
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'motion.css'), ':root { --ease: linear; --duration: 200ms; }\n');

    vi.stubGlobal('bridge', {
      platform: 'darwin',
      cssVariables: async () => cssVars.readVariables(dir),
      onCssChanged: () => () => {},
    });
    usePanelStore.setState({ manager: { view: 'test' } });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const all = (selector: string) => [...host.querySelectorAll(selector)];
    const names = () => all('.cms-collection-name').map((n) => n.textContent);

    const sel: { value: VarsGroupSelection | null } = { value: null };
    function Host() {
      const [value, setValue] = React.useState<VarsGroupSelection | null>(null);
      sel.value = value;
      return React.createElement(
        WithPanelView,
        null,
        React.createElement(VariablesPanel, { project: { path: dir }, selected: value, onSelect: setValue }),
      );
    }
    const render = async () =>
      act(async () => {
        reactRoot.render(React.createElement(Host));
        await settle(40);
      });

    await render();
    expect(names().join('|') === 'motion.css|other.css|tokens.css', ['stylesheets are listed', names().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.cms-collection-count').map((n) => n.textContent).join('|') === '2 variables|2 variables|4 variables', ['with what each one holds', all('.cms-collection-count').map((n) => n.textContent).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sel.value === null, 'and nothing is open yet').toBe(true);

    await act(async () => {
      const col0 = all('.cms-collection')[0];
      if (col0 instanceof HTMLElement) col0.click();
      await settle(30);
    });
    expect(sel.value?.file.endsWith('motion.css'), ['a one-group stylesheet opens straight away', JSON.stringify(sel.value)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(names().join('|') === 'motion.css|other.css|tokens.css', ['and the list stays where it was', names().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.cms-collection.on').length === 1 &&
        all('.cms-collection.on')[0].textContent!.includes('motion.css'), ['with that stylesheet marked as the open one', all('.cms-collection').map((n) => n.className).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(!all('.cms-collection')[0].querySelector('.cms-collection-chevron'), ['and no chevron promising more inside it', 'it still points further in'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      const col2 = all('.cms-collection')[2];
      if (col2 instanceof HTMLElement) col2.click();
      await settle(30);
    });
    expect(!!sel.value, ['opening a stylesheet selects its first group', JSON.stringify(sel.value)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(sel.value?.index === 0 && sel.value.file.endsWith('tokens.css'), ['which is the first one', JSON.stringify(sel.value)].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    expect(names().join('|') === ':root|Light', ['and the groups inside are listed', names().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.cms-collection.on').length === 1 && all('.cms-collection.on')[0].textContent!.includes(':root'), ['the open one is marked', all('.cms-collection').map((n) => n.className).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(all('.cms-collection-count').map((n) => n.textContent).join('|') === '2 variables|2 modes', ['a group of modes says how many', all('.cms-collection-count').map((n) => n.textContent).join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => {
      host.querySelector('.cms-crumb button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(30);
    });
    expect(sel.value === null, 'backing out closes the sheet').toBe(true);
    expect(names().join('|') === 'motion.css|other.css|tokens.css', ['and shows the stylesheets again', names().join('|')].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    await act(async () => reactRoot.unmount());
    host.remove();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
