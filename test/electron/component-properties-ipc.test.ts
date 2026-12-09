// @vitest-environment node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

type IpcHandler = (event: unknown, raw: unknown) => Promise<unknown>;
const ipcHandlers = vi.hoisted(() => new Map<string, IpcHandler>());

vi.mock('electron', () => ({
  ipcMain: {
    handle(channel: string, fn: IpcHandler) {
      ipcHandlers.set(channel, fn);
    },
  },
}));

const { registerComponentProperties } = await import('../../electron-main/properties/componentPropertiesIpc.ts');

const CARD = '---\ninterface Props {\n  title: string;\n}\nconst { title } = Astro.props;\n---\n<h2>{title}</h2>\n';
const temps: string[] = [];

function makeProject(): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ac-props-')));
  temps.push(root);
  fs.mkdirSync(path.join(root, 'src', 'components'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src', 'components', 'Card.astro'), CARD);
  return root;
}

function handler(channel: string, root: string | null): IpcHandler {
  ipcHandlers.clear();
  registerComponentProperties({ projectRoot: () => root });
  const fn = ipcHandlers.get(channel);
  if (!fn) throw new Error(`${channel} was not registered`);
  return fn;
}

afterEach(() => {
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('component properties channels', () => {
  test('component:properties reads the open project when projectPath is empty', async () => {
    const root = makeProject();
    const read = handler('component:properties', root);
    const result = await read(null, { projectPath: '', file: 'src/components/Card.astro' });
    expect(result).toMatchObject({ props: [{ name: 'title', type: 'string' }] });
  });

  test('component:properties needs an open project even when the payload names one', async () => {
    const root = makeProject();
    const read = handler('component:properties', null);
    await expect(read(null, { projectPath: root, file: 'src/components/Card.astro' })).rejects.toThrow('Open a project first.');
  });

  test('component:editProperties reports a conflict when the source is stale', async () => {
    const root = makeProject();
    const edit = handler('component:editProperties', root);
    const result = await edit(null, {
      projectPath: root,
      file: 'src/components/Card.astro',
      source: 'stale',
      change: { kind: 'remove', name: 'title' },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(fs.readFileSync(path.join(root, 'src', 'components', 'Card.astro'), 'utf8')).toBe(CARD);
  });

  test('component:renameProperty keeps a blank name on the Result channel', async () => {
    const root = makeProject();
    const rename = handler('component:renameProperty', root);
    const result = await rename(null, {
      projectPath: root,
      file: 'src/components/Card.astro',
      source: CARD,
      rename: { from: 'title', to: '  ' },
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'rename' } });
  });

  test('malformed payloads reject with the channel and field', async () => {
    const root = makeProject();
    await expect(handler('component:properties', root)(null, { file: 7 })).rejects.toThrow('component:properties: file must be a string');
    await expect(
      handler('component:editProperties', root)(null, { file: 'src/components/Card.astro', source: 1, change: { kind: 'remove', name: 'title' } }),
    ).rejects.toThrow('component:editProperties: source must be a string');
    await expect(
      handler('component:renameProperty', root)(null, { file: 'src/components/Card.astro', source: CARD, rename: { from: 'title' } }),
    ).rejects.toThrow('component:renameProperty: rename.to must be a string');
  });
});
