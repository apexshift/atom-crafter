// @vitest-environment node
// Opening a project moves legacy Framework files onto the Design System contracts.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { migrateDesignSystemFiles } from '../../electron-main/design-system/designSystemMigrate.ts';

describe('migrate Design System files on open', () => {
  let root: string;

  afterEach(() => {
    if (root) fs.rmSync(root, { recursive: true, force: true });
  });

  function project(): string {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'atom-ds-migrate-'));
    return root;
  }

  function write(rel: string, contents: string): void {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  }

  function read(rel: string): string {
    return fs.readFileSync(path.join(root, rel), 'utf8');
  }

  test('legacy files move independently and a known import is rewritten', () => {
    project();
    write('atomcrafter.framework.json', '{"colors":[]}\n');
    write('src/layouts/Layout.astro', "<style is:global>\n  @import '../styles/framework.css';\n</style>\n");
    write('src/styles/framework.css', ':root { --brand: red; }\n');

    migrateDesignSystemFiles(root);

    expect(read('.atomcrafter/design-system.json')).toBe('{"colors":[]}\n');
    expect(read('src/styles/design-system.css')).toBe(':root { --brand: red; }\n');
    expect(read('src/layouts/Layout.astro')).toContain("@import '../styles/design-system.css';");
    expect(fs.existsSync(path.join(root, 'atomcrafter.framework.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/styles/framework.css'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.atomcrafter/project.json'))).toBe(false);
  });

  test('a root framework.css moves on its own and its import is rewritten', () => {
    project();
    write('framework.css', '/* root */\n');
    write('src/layouts/Base.astro', "@import '../framework.css';\n");

    migrateDesignSystemFiles(root);

    expect(read('src/styles/design-system.css')).toBe('/* root */\n');
    expect(read('src/layouts/Base.astro')).toContain("../styles/design-system.css");
    expect(fs.existsSync(path.join(root, 'framework.css'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.atomcrafter/design-system.json'))).toBe(false);
  });

  test('breakpoints move without waiting for settings', () => {
    project();
    write('atomcrafter.breakpoints.json', '[{"id":"desktop","base":true}]\n');

    migrateDesignSystemFiles(root);

    expect(read('.atomcrafter/breakpoints.json')).toBe('[{"id":"desktop","base":true}]\n');
    expect(fs.existsSync(path.join(root, 'atomcrafter.breakpoints.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.atomcrafter/design-system.json'))).toBe(false);
  });

  test('when both a legacy file and the new file exist, the new file is kept', () => {
    project();
    write('atomcrafter.framework.json', '{"from":"old"}\n');
    write('.atomcrafter/design-system.json', '{"from":"new"}\n');
    write('src/styles/framework.css', '/* old */\n');
    write('src/styles/design-system.css', '/* new */\n');
    write('framework.css', '/* root */\n');
    write('atomcrafter.breakpoints.json', '[]\n');
    write('.atomcrafter/breakpoints.json', '[{"id":"desktop"}]\n');

    migrateDesignSystemFiles(root);

    expect(read('.atomcrafter/design-system.json')).toBe('{"from":"new"}\n');
    expect(read('src/styles/design-system.css')).toBe('/* new */\n');
    expect(read('.atomcrafter/breakpoints.json')).toBe('[{"id":"desktop"}]\n');
    expect(fs.existsSync(path.join(root, 'atomcrafter.framework.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'src/styles/framework.css'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'framework.css'))).toBe(false);
    expect(fs.existsSync(path.join(root, 'atomcrafter.breakpoints.json'))).toBe(false);
  });

  test('only an @import of a legacy path is rewritten', () => {
    project();
    write('src/layouts/Layout.astro', "/* see ../framework.css */\n@import '../framework.css';\n");

    migrateDesignSystemFiles(root);

    expect(read('src/layouts/Layout.astro')).toBe(
      "/* see ../framework.css */\n@import '../styles/design-system.css';\n",
    );
  });

  test('migration does not create or alter project meta', () => {
    project();
    write('.atomcrafter/project.json', '{"version":1,"starter":"other"}\n');
    write('atomcrafter.framework.json', '{}\n');

    migrateDesignSystemFiles(root);

    expect(read('.atomcrafter/project.json')).toBe('{"version":1,"starter":"other"}\n');
  });

  test('opening a project runs this migration', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const main = fs.readFileSync(path.join(here, '..', '..', 'electron-main', 'app', 'main.ts'), 'utf8');
    const open = main.slice(main.indexOf('function setProjectRoot'));
    expect(open.startsWith('function setProjectRoot')).toBe(true);
    expect(open.slice(0, open.indexOf('\nfunction '))).toContain('migrateDesignSystemFiles(');
  });
});
