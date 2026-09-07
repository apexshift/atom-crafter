// The variables panel: stylesheets, and what is in them.
// Ported from test/vars-panel.js — uses Vitest jsdom + React.

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import VariablesPanel from '../src/panels/VariablesPanel.jsx';

const require = createRequire(fileURLToPath(import.meta.url));
const cssVars = require('../electron/cssVars.js');

const check = (what: string, condition: boolean, detail?: string) => {
  expect(condition, detail ? `${what}\n    ${detail}` : what).toBe(true);
};
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe('vars-panel — stylesheets, and what is in them', () => {
  test('opening a stylesheet opens its first group', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-vp-'));
    fs.mkdirSync(path.join(dir, 'src', 'styles'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src', 'styles', 'tokens.css'),
      ':root {\n  --blue: #0af;\n  --ink: #111;\n}\n\n.light { --bg: white; }\n.dark { --bg: black; }\n'
    );
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'other.css'), '.card { --lift: 2px; --shade: 4px; }\n');
    fs.writeFileSync(path.join(dir, 'src', 'styles', 'motion.css'), ':root { --ease: linear; --duration: 200ms; }\n');

    (window as any).avb = {
      cssVariables: async () => cssVars.readVariables(dir),
      onCssChanged: () => () => {},
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const reactRoot = createRoot(host);
    const all = (selector: string) => [...host.querySelectorAll(selector)];
    const names = () => all('.cms-collection-name').map((n) => n.textContent);

    let selected: any = null;
    function Host() {
      const [value, setValue] = React.useState(null);
      selected = value;
      return React.createElement(VariablesPanel, {
        project: { path: dir },
        selected: value,
        onSelect: setValue,
      });
    }
    const render = async () =>
      act(async () => {
        reactRoot.render(React.createElement(Host));
        await settle(40);
      });

    await render();
    check('stylesheets are listed', names().join('|') === 'motion.css|other.css|tokens.css', names().join('|'));
    check(
      'with what each one holds',
      all('.cms-collection-count').map((n) => n.textContent).join('|') === '2 variables|2 variables|4 variables',
      all('.cms-collection-count').map((n) => n.textContent).join('|')
    );
    check('and nothing is open yet', selected === null);

    await act(async () => {
      (all('.cms-collection')[0] as HTMLElement).click();
      await settle(30);
    });
    check('a one-group stylesheet opens straight away', selected?.file.endsWith('motion.css'), JSON.stringify(selected));
    check('and the list stays where it was', names().join('|') === 'motion.css|other.css|tokens.css', names().join('|'));
    check(
      'with that stylesheet marked as the open one',
      all('.cms-collection.on').length === 1 &&
        all('.cms-collection.on')[0].textContent!.includes('motion.css'),
      all('.cms-collection').map((n) => n.className).join('|')
    );
    check(
      'and no chevron promising more inside it',
      !all('.cms-collection')[0].querySelector('.cms-collection-chevron'),
      'it still points further in'
    );

    await act(async () => {
      (all('.cms-collection')[2] as HTMLElement).click();
      await settle(30);
    });
    check('opening a stylesheet selects its first group', !!selected, JSON.stringify(selected));
    check('which is the first one', selected?.index === 0 && selected.file.endsWith('tokens.css'), JSON.stringify(selected));

    check('and the groups inside are listed', names().join('|') === ':root|Light', names().join('|'));
    check(
      'the open one is marked',
      all('.cms-collection.on').length === 1 && all('.cms-collection.on')[0].textContent!.includes(':root'),
      all('.cms-collection').map((n) => n.className).join('|')
    );
    check(
      'a group of modes says how many',
      all('.cms-collection-count').map((n) => n.textContent).join('|') === '2 variables|2 modes',
      all('.cms-collection-count').map((n) => n.textContent).join('|')
    );

    await act(async () => {
      host.querySelector('.cms-crumb button')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await settle(30);
    });
    check('backing out closes the sheet', selected === null);
    check(
      'and shows the stylesheets again',
      names().join('|') === 'motion.css|other.css|tokens.css',
      names().join('|')
    );

    await act(async () => reactRoot.unmount());
    host.remove();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
