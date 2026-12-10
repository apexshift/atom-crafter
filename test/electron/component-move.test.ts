// @vitest-environment jsdom

import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fireEvent, screen } from '@testing-library/react';
import { moveComponentFile } from '../../electron-main/properties/componentMove.ts';
import PalettePanel from '../../electron-renderer/features/components/PalettePanel.tsx';
import { componentNameError, toComponentName } from '../../electron-renderer/features/props/component-model/componentName.js';

function projectWithCard() {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-move-'));
  const write = (rel: string, text: string) => {
    const full = path.join(project, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  };
  write(
    'tsconfig.json',
    JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } } }),
  );
  write(
    'src/components/Card.astro',
    "---\nimport { Image } from 'astro:assets';\nimport Button from './Button.astro';\n---\n<div></div>\n",
  );
  write(
    'src/pages/index.astro',
    "---\nimport Card from '../components/Card.astro';\nimport Button from '../components/Button.astro';\n---\n<Card />\n",
  );
  write(
    'src/pages/about.astro',
    "---\nimport Card from '@/components/Card.astro';\n---\n<Card />\n",
  );
  return project;
}

const read = (project: string, rel: string) => fs.readFileSync(path.join(project, rel), 'utf8');

describe('component:move', () => {
  test('moves into a folder and rewrites the page import and the component import', () => {
    const project = projectWithCard();
    const marked: string[] = [];
    try {
      const moved = moveComponentFile({
        projectPath: project,
        fromPath: path.join(project, 'src/components/Card.astro'),
        folder: 'marketing',
        markWrite: (file) => marked.push(file),
      });
      expect(moved.rel).toBe('src/components/marketing/Card.astro');
      expect(moved.path).toBe(path.join(project, 'src/components/marketing/Card.astro'));
      expect(fs.existsSync(path.join(project, 'src/components/Card.astro'))).toBe(false);
      expect(read(project, 'src/pages/index.astro')).toContain("import Card from '../components/marketing/Card.astro'");
      expect(read(project, 'src/pages/index.astro')).toContain("import Button from '../components/Button.astro'");
      expect(read(project, 'src/pages/about.astro')).toContain("import Card from '../components/marketing/Card.astro'");
      const card = read(project, 'src/components/marketing/Card.astro');
      expect(card).toContain("import Button from '../Button.astro'");
      expect(card).toContain("import { Image } from 'astro:assets'");
      const markedRel = marked.map((file) => file.slice(project.length + 1).split(path.sep).join('/'));
      expect(markedRel).toContain('src/pages/index.astro');
      expect(markedRel).toContain('src/pages/about.astro');
      expect(markedRel).toContain('src/components/Card.astro');
      expect(markedRel).toContain('src/components/marketing/Card.astro');

      const back = moveComponentFile({
        projectPath: project,
        fromPath: moved.path,
        folder: '',
        markWrite: () => {},
      });
      expect(back.rel).toBe('src/components/Card.astro');
      expect(fs.existsSync(path.join(project, 'src/components/marketing/Card.astro'))).toBe(false);
      expect(read(project, 'src/components/Card.astro')).toContain("import Button from './Button.astro'");
      expect(read(project, 'src/pages/index.astro')).toContain("import Card from '../components/Card.astro'");
      expect(read(project, 'src/pages/about.astro')).toContain("import Card from '../components/Card.astro'");
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });

  test('refuses a destination outside src/components', () => {
    const project = projectWithCard();
    const fromPath = path.join(project, 'src/components/Card.astro');
    const before = fs.readFileSync(fromPath, 'utf8');
    try {
      expect(() => moveComponentFile({ projectPath: project, fromPath, folder: '../outside' })).toThrow(/invalid folder/i);
      expect(fs.readFileSync(fromPath, 'utf8')).toBe(before);
      expect(read(project, 'src/pages/index.astro')).toContain("import Card from '../components/Card.astro'");
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });

  test('does nothing when the file is already in that folder', () => {
    const project = projectWithCard();
    const fromPath = path.join(project, 'src/components/marketing/Card.astro');
    fs.mkdirSync(path.dirname(fromPath), { recursive: true });
    fs.renameSync(path.join(project, 'src/components/Card.astro'), fromPath);
    const before = fs.readFileSync(fromPath, 'utf8');
    const marked: string[] = [];
    try {
      const moved = moveComponentFile({
        projectPath: project,
        fromPath,
        folder: 'marketing',
        markWrite: (file) => marked.push(file),
      });
      expect(moved.path).toBe(fromPath);
      expect(moved.rel).toBe('src/components/marketing/Card.astro');
      expect(marked).toEqual([]);
      expect(fs.readFileSync(fromPath, 'utf8')).toBe(before);
      expect(read(project, 'src/pages/index.astro')).toContain("import Card from '../components/Card.astro'");
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });

  test('refuses a destination folder that points outside the project', () => {
    const project = projectWithCard();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-move-out-'));
    const fromPath = path.join(project, 'src/components/Card.astro');
    const before = fs.readFileSync(fromPath, 'utf8');
    const pageBefore = read(project, 'src/pages/index.astro');
    fs.symlinkSync(outside, path.join(project, 'src/components/marketing'));
    try {
      expect(() => moveComponentFile({ projectPath: project, fromPath, folder: 'marketing' })).toThrow(/outside the project/i);
      expect(fs.readFileSync(fromPath, 'utf8')).toBe(before);
      expect(read(project, 'src/pages/index.astro')).toBe(pageBefore);
      expect(fs.existsSync(path.join(outside, 'Card.astro'))).toBe(false);
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test('refuses a new folder under a shortcut that leaves the project', () => {
    const project = projectWithCard();
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'atomcrafter-move-out-'));
    const fromPath = path.join(project, 'src/components/Card.astro');
    const before = fs.readFileSync(fromPath, 'utf8');
    const pageBefore = read(project, 'src/pages/index.astro');
    fs.symlinkSync(outside, path.join(project, 'src/components/linked'));
    try {
      expect(() => moveComponentFile({ projectPath: project, fromPath, folder: 'linked/Nested' })).toThrow(/outside the project/i);
      expect(fs.readFileSync(fromPath, 'utf8')).toBe(before);
      expect(read(project, 'src/pages/index.astro')).toBe(pageBefore);
      expect(fs.existsSync(path.join(outside, 'Nested'))).toBe(false);
      expect(fs.readdirSync(outside)).toEqual([]);
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  test('refuses a destination that already has that file', () => {
    const project = projectWithCard();
    const fromPath = path.join(project, 'src/components/Card.astro');
    const taken = path.join(project, 'src/components/marketing/Card.astro');
    fs.mkdirSync(path.dirname(taken), { recursive: true });
    fs.writeFileSync(taken, '<div>taken</div>\n');
    try {
      expect(() => moveComponentFile({ projectPath: project, fromPath, folder: 'marketing' })).toThrow(/already exists/i);
      expect(fs.readFileSync(taken, 'utf8')).toBe('<div>taken</div>\n');
      expect(read(project, 'src/pages/index.astro')).toContain("import Card from '../components/Card.astro'");
    } finally {
      fs.rmSync(project, { recursive: true, force: true });
    }
  });
});

describe('PalettePanel folders', () => {
  test('search shows an icon, folders can be deleted, and a query expands a match', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    try {
      await act(async () => {
        root.render(
          React.createElement(PalettePanel, {
            components: [
              { path: '/p/src/components/Card.astro', name: 'Card', folder: '' },
              { path: '/p/src/components/marketing/Hero.astro', name: 'Hero', folder: 'marketing' },
            ],
            folders: ['marketing', 'promo'],
            devUrl: null,
            onInsert: () => {},
            toComponentName,
            componentNameError,
            onCreateComponent: () => {},
            onCreateBlankComponent: () => {},
            onMoveComponent: () => true,
            onDeleteFolder: () => {},
          }),
        );
      });

      const input = screen.getByRole('textbox', { name: 'Search components' });
      expect(input.getAttribute('placeholder')).toBe('Search components');
      expect(input.parentElement?.querySelector('svg')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Delete marketing folder' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Delete promo folder' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Delete components folder' })).toBeNull();
      expect(screen.getByRole('button', { name: 'components2' }).getAttribute('aria-expanded')).toBe('true');
      expect(screen.queryByText('Hero')).toBeNull();
      expect(screen.getByRole('button', { name: 'marketing1' }).getAttribute('aria-expanded')).toBe('false');

      await act(async () => {
        fireEvent.change(input, { target: { value: 'hero' } });
      });
      expect(screen.getByText('Hero')).toBeTruthy();
      expect(screen.queryByText('Card')).toBeNull();
      expect(screen.getByRole('button', { name: 'marketing1' }).getAttribute('aria-expanded')).toBe('true');

      await act(async () => {
        fireEvent.change(input, { target: { value: '' } });
      });
      expect(screen.queryByText('Hero')).toBeNull();
      expect(screen.getByText('Card')).toBeTruthy();
    } finally {
      await act(async () => {
        root.unmount();
      });
      container.remove();
    }
  });
});
