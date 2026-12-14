// @vitest-environment jsdom

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, test } from 'vitest';
import StructurePanel from '../../electron-renderer/features/structure/StructurePanel.tsx';
import Panel from '../../electron-renderer/primitives/ui/Panel.tsx';
import { useWorkspaceStore as usePanelStore } from '../../electron-renderer/client/workspace/useWorkspaceStore.ts';
import { matchEvent, type AppMode } from '../../electron-renderer/app/shortcuts/matcher.ts';
import { parsePage } from '../../engine/astro/parsePage.ts';
import { serializePage } from '../../engine/astro/print.ts';
import { setComment } from '../../engine/page/pageModel.ts';
import PropsPanel from '../../electron-renderer/features/props/PropsPanel.tsx';
import { commentAbove } from '../../electron-renderer/app/sessionInspectorView.ts';
import { noteText } from '../../engine/drag/treeSelection.ts';
import { findNodeById } from '../../engine/page/pageModelQueries.ts';
import type { PageModel } from '../../engine/page/pageModel.ts';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const SOURCE = `---
import Card from '../components/Card.astro';
---
<!-- Hero -->
<section class="hero"></section>
<p class="ace-t3h83t4f lead"></p>
<Card />
`;

function harness(withSettings = false) {
  usePanelStore.setState({ manager: { view: 'test' }, inspector: { view: null } });
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const parsed = parsePage(SOURCE);
  if (!parsed.editable) throw new Error(parsed.reason);
  const picks: string[] = [];
  const opened: string[] = [];
  const state = { model: parsed.model, picks, opened };
  const idOf = (pick: (m: PageModel) => PageModel['nodes'][number] | undefined) => pick(state.model)?.id ?? '';
  const ids = {
    section: idOf((m) => m.nodes.find((n) => n.kind === 'element' && n.name === 'section')),
    p: idOf((m) => m.nodes.find((n) => n.kind === 'element' && n.name === 'p')),
    card: idOf((m) => m.nodes.find((n) => n.kind === 'component')),
  };

  function Host({ selectedId }: { selectedId: string }) {
    const [model, setModel] = useState(state.model);
    state.model = model;
    return (
      <Panel name="manager" available>
        <Panel.View id="test">
          <StructurePanel
            pageState={{ editable: true, model, path: '/p/src/pages/index.astro', source: SOURCE, dirty: false }}
            currentLayoutName=""
            selectedId={selectedId}
            beforeIds={new Set<string>()}
            afterIds={new Set<string>()}
            pseudoScope={null}
            onSelect={(id) => state.picks.push(id)}
            onOpenComponent={(name) => state.opened.push(name)}
            onSetLabel={(id, text) => setModel((m) => setComment(m, id, text).model)}
            onDropComponent={() => {}}
            onMoveNode={() => {}}
            onRemoveNode={() => {}}
            onCopyNode={() => {}}
            onDuplicateNode={() => {}}
            onConvertNode={() => {}}
            onUnlinkNode={() => {}}
            onPasteNode={() => {}}
            onRawChange={() => {}}
          />
        </Panel.View>
        {withSettings && (
          <PropsPanel
            node={findNodeById(model.nodes, selectedId)}
            schema={[]}
            mode="settings"
            projectPath="/p"
            label={noteText(commentAbove(model, selectedId)?.value)}
            onSetLabel={(text) => setModel((m) => setComment(m, selectedId, text).model)}
            onChangeTag={async () => true}
            tagOptions={[]}
            onSetProp={() => {}}
            onSetProps={() => {}}
            onRenameProp={() => {}}
            onOpenCode={() => {}}
            onSetText={() => {}}
            onSetContent={() => {}}
            onSetInline={() => {}}
          />
        )}
      </Panel>
    );
  }

  const render = async (selectedId: string) => {
    await act(async () => {
      root.render(<Host selectedId={selectedId} />);
      await settle(20);
    });
  };
  const row = (id: string) => host.querySelector<HTMLElement>(`.structure-node[data-node-id="${id}"]`)!;
  const input = () => host.querySelector<HTMLInputElement>('input[aria-label="Rename label"]');
  const press = async (target: EventTarget, key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    await act(async () => {
      target.dispatchEvent(event);
      await settle(0);
    });
    return event;
  };
  const type = async (value: string) => {
    const field = input();
    if (!field) throw new Error('no rename input');
    await act(async () => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(0);
    });
  };
  const rename = async (id: string) => {
    await act(async () => {
      row(id).focus();
      await settle(0);
    });
    await press(row(id), 'F2');
  };
  const source = () => serializePage(state.model);
  const layerLabel = () => host.querySelector<HTMLInputElement>('input[aria-label="Layer label"]');
  const fillLayerLabel = async (value: string) => {
    const field = layerLabel();
    if (!field) throw new Error('no Layer label field');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    await act(async () => {
      setter?.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await settle(0);
    });
  };
  const unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  return { host, state, ids, render, row, input, press, type, rename, source, layerLabel, fillLayerLabel, unmount };
}

describe('renaming a Structure row', () => {
  test('F2 opens the label in place, and Enter writes a new label as a JSX comment', async () => {
    const ui = harness();
    await ui.render(ui.ids.p);
    await ui.rename(ui.ids.p);
    expect(ui.input()?.value).toBe('');
    expect(document.activeElement).toBe(ui.input());

    await ui.type('Lead copy');
    await ui.press(ui.input()!, 'Enter');

    expect(ui.input()).toBeNull();
    expect(ui.row(ui.ids.p).querySelector('.row-name')?.textContent).toBe('Lead copy');
    expect(ui.source()).toContain('{/* Lead copy */}\n<p class="ace-t3h83t4f lead"></p>');
    expect(document.activeElement).toBe(ui.row(ui.ids.p));
    await ui.unmount();
  });

  test('renaming an HTML-comment label keeps it HTML, and blur commits', async () => {
    const ui = harness();
    await ui.render(ui.ids.section);
    await ui.rename(ui.ids.section);
    expect(ui.input()?.value).toBe('Hero');

    await ui.type('Intro');
    await act(async () => {
      ui.input()!.blur();
      await settle(0);
    });

    expect(ui.source()).toContain('<!-- Intro -->\n<section class="hero"></section>');
    await ui.unmount();
  });

  test('Escape cancels, and an empty label removes the comment', async () => {
    const ui = harness();
    await ui.render(ui.ids.section);
    await ui.rename(ui.ids.section);
    await ui.type('Nope');
    await ui.press(ui.input()!, 'Escape');
    expect(ui.input()).toBeNull();
    expect(ui.source()).toContain('<!-- Hero -->');
    expect(document.activeElement).toBe(ui.row(ui.ids.section));

    await ui.rename(ui.ids.section);
    await ui.type('');
    await ui.press(ui.input()!, 'Enter');
    expect(ui.source()).not.toContain('Hero');
    expect(ui.row(ui.ids.section).querySelector('.row-name')?.textContent).toBe('.hero');
    await ui.unmount();
  });

  test('double-clicking a component row renames it, and the row menu still opens the component', async () => {
    const ui = harness();
    await ui.render(ui.ids.card);
    await act(async () => {
      ui.row(ui.ids.card).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await settle(0);
    });
    expect(ui.input()).not.toBeNull();
    expect(ui.state.opened).toEqual([]);
    await ui.press(ui.input()!, 'Escape');

    await act(async () => {
      ui.row(ui.ids.card).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 10, clientY: 10 }));
      await settle(0);
    });
    const open = [...ui.host.ownerDocument.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
      (item) => item.textContent === 'Open component',
    );
    expect(open?.disabled).toBe(false);
    await act(async () => {
      open!.click();
      await settle(0);
    });
    expect(ui.state.opened).toEqual(['Card']);
    await ui.unmount();
  });

  test('keys typed in the label reach neither the tree nor the global commands', async () => {
    const ui = harness();
    await ui.render(ui.ids.p);
    await ui.rename(ui.ids.p);

    const mode: AppMode = { preview: false, cms: false, codeDock: false, codeFullscreen: false, drilledIn: false };
    const heard: Array<string | null> = [];
    const listen = (e: Event) => {
      if (e instanceof KeyboardEvent) heard.push(matchEvent(e, mode));
    };
    window.addEventListener('keydown', listen);
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'Home', 'Delete', 'Backspace']) await ui.press(ui.input()!, key);
    window.removeEventListener('keydown', listen);

    expect(heard).toEqual([]);
    expect(ui.state.picks).toEqual([]);
    expect(ui.input()).not.toBeNull();
    await ui.unmount();
  });
});

describe('the Layer label in Settings', () => {
  test('sits first in Settings and shows the label above the element', async () => {
    const ui = harness(true);
    await ui.render(ui.ids.section);
    const fields = [...ui.host.querySelectorAll('.props-field .prop-label')].map((l) => l.textContent?.trim());
    expect(fields.slice(fields.indexOf('Layer label'))).toEqual(['Layer label', 'Tag', 'class']);
    expect(ui.layerLabel()?.value).toBe('Hero');
    await ui.unmount();
  });

  test('Settings and Structure label edits round-trip', async () => {
    const ui = harness(true);
    await ui.render(ui.ids.p);
    expect(ui.layerLabel()?.value).toBe('');

    await ui.fillLayerLabel('Lead');
    expect(ui.row(ui.ids.p).querySelector('.row-name')?.textContent).toBe('Lead');
    expect(ui.source()).toContain('{/* Lead */}\n<p class="ace-t3h83t4f lead"></p>');

    await ui.rename(ui.ids.p);
    expect(ui.input()?.value).toBe('Lead');
    await ui.type('Intro copy');
    await ui.press(ui.input()!, 'Enter');
    expect(ui.layerLabel()?.value).toBe('Intro copy');
    expect(ui.source()).toContain('{/* Intro copy */}\n<p');

    await ui.fillLayerLabel('');
    expect(ui.row(ui.ids.p).querySelector('.row-name')?.textContent).toBe('.lead');
    expect(ui.source()).not.toContain('Intro copy');
    await ui.unmount();
  });
});
