// Move the author's legacy Framework files onto the Design System contracts
// when a project opens. Never creates or edits project meta.

import fs from 'node:fs';
import path from 'node:path';
import { moveProjectFile, removeProjectFile, writeProjectText } from '../fs/projectText.ts';
import { markSelfWrite } from '../project/watch.ts';

export const DESIGN_SYSTEM_JSON = path.join('.atomcrafter', 'design-system.json');
export const DESIGN_SYSTEM_CSS = path.join('src', 'styles', 'design-system.css');
export const BREAKPOINTS_JSON_REL = path.join('.atomcrafter', 'breakpoints.json');

const LEGACY_JSON = 'atomcrafter.framework.json';
const LEGACY_BREAKPOINTS = 'atomcrafter.breakpoints.json';
const LEGACY_CSS_STYLES = path.join('src', 'styles', 'framework.css');
const LEGACY_CSS_ROOT = 'framework.css';

const LEGACY_IMPORTS = [
  "@import '../styles/framework.css'",
  '@import "../styles/framework.css"',
  "@import '../framework.css'",
  '@import "../framework.css"',
];
const DESIGN_SYSTEM_IMPORTS = [
  "@import '../styles/design-system.css'",
  '@import "../styles/design-system.css"',
  "@import '../styles/design-system.css'",
  '@import "../styles/design-system.css"',
];

export function rewriteDesignSystemImports(source: string): string {
  let next = source;
  for (let i = 0; i < LEGACY_IMPORTS.length; i++) {
    const legacy = LEGACY_IMPORTS[i];
    const replacement = DESIGN_SYSTEM_IMPORTS[i];
    if (legacy !== undefined && replacement !== undefined) next = next.split(legacy).join(replacement);
  }
  return next;
}

function preferNew(root: string, legacyRel: string, nextRel: string): void {
  const legacy = path.join(root, legacyRel);
  const next = path.join(root, nextRel);
  if (!fs.existsSync(legacy)) return;
  markSelfWrite(legacy);
  if (fs.existsSync(next)) {
    removeProjectFile(root, legacy);
    return;
  }
  markSelfWrite(next);
  fs.mkdirSync(path.dirname(next), { recursive: true });
  moveProjectFile(root, legacy, next);
}

function dropIfPresent(root: string, abs: string): void {
  if (!fs.existsSync(abs)) return;
  markSelfWrite(abs);
  removeProjectFile(root, abs);
}

function migrateCss(root: string): void {
  const dest = path.join(root, DESIGN_SYSTEM_CSS);
  const styled = path.join(root, LEGACY_CSS_STYLES);
  const rootCss = path.join(root, LEGACY_CSS_ROOT);
  if (fs.existsSync(dest)) {
    dropIfPresent(root, styled);
    dropIfPresent(root, rootCss);
    return;
  }
  if (fs.existsSync(styled)) {
    markSelfWrite(styled);
    markSelfWrite(dest);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    moveProjectFile(root, styled, dest);
    dropIfPresent(root, rootCss);
    return;
  }
  if (fs.existsSync(rootCss)) {
    markSelfWrite(rootCss);
    markSelfWrite(dest);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    moveProjectFile(root, rootCss, dest);
  }
}

function rewriteImports(root: string): void {
  const src = path.join(root, 'src');
  const visit = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        visit(full);
        continue;
      }
      if (!/\.astro$/i.test(entry.name)) continue;
      let source: string;
      try {
        source = fs.readFileSync(full, 'utf8');
      } catch {
        continue;
      }
      const next = rewriteDesignSystemImports(source);
      if (next === source) continue;
      markSelfWrite(full);
      writeProjectText(root, full, next);
    }
  };
  visit(src);
}

export function migrateDesignSystemFiles(root: string): void {
  preferNew(root, LEGACY_JSON, DESIGN_SYSTEM_JSON);
  preferNew(root, LEGACY_BREAKPOINTS, BREAKPOINTS_JSON_REL);
  migrateCss(root);
  rewriteImports(root);
}
