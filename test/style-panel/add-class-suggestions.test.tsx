// Add a selector offers names from markup and scripts under src/ and public/.
// Typing btnprim offers .button-primary. A stylesheet class stays on the
// substring list. Multi-select has no selector field, so Add class there
// keeps the same markup offer. The Settings class field is unchanged.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { readMarkupClasses } from '../../electron-main/project/markupClasses.ts';
import { DEFAULT_BREAKPOINTS, baseBreakpoint } from '../../shared/breakpoints.ts';
import { usePageStore, selectMarkupClasses, selectProjectClasses } from '../../electron-renderer/client/page/usePageStore.ts';
import StylePanel from '../../electron-renderer/features/style-panel/StylePanel.tsx';
import { SelectorPicker } from '../../electron-renderer/features/style-panel/SelectorPicker.tsx';
import { useStyleStore } from '../../electron-renderer/features/style-panel/useStyleStore.ts';
import ClassInput from '../../electron-renderer/primitives/ui/ClassInput.tsx';

const MIXED = ['only-in-sheet', 'button-primary'];

function writeProject(root: string) {
  const files: Record<string, string> = {
    'src/pages/index.astro': [
      '---',
      "const kind = 'x'",
      '---',
      '<div class="button-primary"></div>',
      '<div class:list={["from-list"]}></div>',
      '<div class={`not-a-real-${kind}`}></div>',
      '<div class={`from-static-template`}></div>',
    ].join('\n'),
    'src/components/Button.tsx': 'export function Button() { return <div className="from-classname" /> }\n',
    'src/scripts/toggle.ts': [
      'export function mark(el: Element, id: string) {',
      '  el.classList.add("from-script")',
      '  el.classList.add(`skip-${id}`)',
      '}',
    ].join('\n'),
    'public/widget.js': 'document.body.classList.add("from-public")\n',
    'public/snippet.html': '<div class="from-public-markup"></div>\n',
    'src/styles/app.css': '.only-in-sheet { color: red; }\n',
  };
  for (const [rel, text] of Object.entries(files)) {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
}

function Fields({
  selectedCount,
  onAdd,
}: {
  selectedCount: number;
  onAdd: (className: string) => void;
}) {
  const markupClasses = usePageStore(selectMarkupClasses);
  const projectClasses = usePageStore(selectProjectClasses);
  const node = selectedCount === 1 ? { id: 'n1' } : null;
  return (
    <>
      <StylePanel
        project={{ path: '/tmp/demo' }}
        model={{ nodes: [{ id: 'n1', kind: 'element', name: 'div' }] }}
        node={node}
        selectedIds={selectedCount > 1 ? ['n1', 'n2'] : ['n1']}
        activeBreakpoint={baseBreakpoint(DEFAULT_BREAKPOINTS).id}
        breakpoints={DEFAULT_BREAKPOINTS}
        onAddClass={onAdd}
        projectClasses={projectClasses}
        markupClasses={markupClasses}
        hasStyleSurface={false}
      />
      <SelectorPicker
        selectors={[]}
        suggestions={[]}
        activeSelector=""
        activePicked={false}
        busy={false}
        loading={false}
        onSelect={() => {}}
        onDeselect={() => {}}
        elementChip={{ kind: 'none' }}
        winnersOpen={false}
        onSelectElement={() => {}}
        onAdd={onAdd}
      />
      <label>
        Class
        <ClassInput value="" suggestions={projectClasses} onChange={() => {}} />
      </label>
    </>
  );
}

const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

async function typeInto(input: HTMLInputElement, value: string) {
  if (!valueSetter) throw new Error('input value setter missing');
  await act(async () => {
    input.focus();
    valueSetter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function optionTexts(root: ParentNode, label: string): string[] {
  const list = root.querySelector(`[aria-label="${label}"]`);
  if (!list) return [];
  return [...list.querySelectorAll('[role="option"]')].map((el) => (el.textContent ?? '').trim());
}

describe('Add class suggestions', () => {
  let rootDir: string;
  let host: HTMLDivElement;
  let root: Root;
  const added: string[] = [];

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    fs.rmSync(rootDir, { recursive: true, force: true });
    vi.unstubAllGlobals();
    usePageStore.setState({ projectClasses: [], markupClasses: [] });
    useStyleStore.getState().setHostData({ projectPath: null, projectClasses: [], selectedId: null, nodes: [] });
  });

  test('Add a selector offers markup and script classes, and a stylesheet class stays on substring match', async () => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'add-class-'));
    writeProject(rootDir);
    usePageStore.setState({
      markupClasses: readMarkupClasses(rootDir),
      projectClasses: MIXED,
    });
    vi.stubGlobal('bridge', {
      platform: 'darwin',
      onCssChanged: () => () => {},
      listStyleFiles: async () => ({ files: [] }),
      listAstroStyleFiles: async () => ({ files: [] }),
      listAssets: async () => ({ entries: [] }),
      readStyleFile: async () => ({ css: '' }),
    });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    added.length = 0;

    const show = (selectedCount: number) => act(async () => {
      root.render(<Fields selectedCount={selectedCount} onAdd={(name) => added.push(name)} />);
    });
    await show(1);
    expect(host.querySelector('input[aria-label="Class name"]'), 'the single-element panel has no second class field').toBeNull();

    const openSelector = async () => {
      const well = host.querySelector('.embed-editor_selector-well');
      if (!(well instanceof HTMLElement)) throw new Error('selector field missing');
      await act(async () => {
        well.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
    };
    const selector = () => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Add a selector"]');
      if (!input) throw new Error('selector field did not open');
      return input;
    };
    const offered = () => [...host.querySelectorAll('.embed-editor_suggest-sel')].map((el) => (el.textContent ?? '').trim());

    await openSelector();
    await typeInto(selector(), 'btnprim');
    expect(offered()).toContain('.button-primary');

    await typeInto(selector(), 'fromclass');
    expect(offered()).toContain('.from-classname');

    await typeInto(selector(), 'fromlist');
    expect(offered()).toContain('.from-list');

    await typeInto(selector(), 'fromscript');
    expect(offered()).toContain('.from-script');

    await typeInto(selector(), 'frompublic');
    expect(offered()).toContain('.from-public');

    await typeInto(selector(), 'frompublicmarkup');
    expect(offered()).toContain('.from-public-markup');

    await typeInto(selector(), 'fromstatictemplate');
    expect(offered()).toContain('.from-static-template');

    await typeInto(selector(), 'notareal');
    expect(offered()).toEqual([]);

    await typeInto(selector(), 'onlyinsheet');
    expect(offered()).not.toContain('.only-in-sheet');

    await typeInto(selector(), 'btnprim');
    const pick = [...host.querySelectorAll('[aria-label="Selector suggestions"] [role="option"]')]
      .find((el) => el.textContent?.includes('button-primary'));
    if (!(pick instanceof HTMLButtonElement)) throw new Error('button-primary was not offered');
    await act(async () => { pick.click(); });
    expect(added).toEqual(['.button-primary']);

    await typeInto(selector(), 'brand-new');
    expect(offered()).toEqual([]);
    await act(async () => {
      selector().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(added).toEqual(['.button-primary', 'brand-new']);

    await typeInto(selector(), 'zzzznotaclass');
    expect(offered()).toEqual([]);

    await typeInto(selector(), 'sheet');
    expect(offered()).toContain('.only-in-sheet');

    const settings = host.querySelector<HTMLInputElement>('.class-input-field');
    if (!settings) throw new Error('Settings class field missing');
    await typeInto(settings, 'sheet');
    const settingsList = host.querySelector('.class-suggest');
    expect(settingsList?.textContent ?? '').toContain('only-in-sheet');

    await show(2);
    expect(host.textContent ?? '').toContain('2 elements selected');
    const classInput = () => {
      const input = host.querySelector<HTMLInputElement>('input[aria-label="Class name"]');
      if (!input) throw new Error('Add class field missing');
      return input;
    };
    const classOffers = () => optionTexts(host, 'Class suggestions');
    await typeInto(classInput(), 'btnprim');
    expect(classOffers()).toContain('button-primary');
    await typeInto(classInput(), 'onlyinsheet');
    expect(classOffers()).toEqual([]);
    await typeInto(classInput(), 'btnprim');
    const multiPick = [...host.querySelectorAll('[aria-label="Class suggestions"] [role="option"]')]
      .find((el) => el.textContent === 'button-primary');
    if (!(multiPick instanceof HTMLButtonElement)) throw new Error('multi-select did not offer button-primary');
    await act(async () => { multiPick.click(); });
    expect(added).toEqual(['.button-primary', 'brand-new', 'button-primary']);
  });
});
