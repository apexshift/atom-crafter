#!/usr/bin/env node
//
// Generates docs/theme-api/ from src/tokens/components/*.css.
//
//   pnpm tokens:docs
//
// Output is deterministic — re-running on unchanged sources produces
// identical files. The version in tokens.json increments only when the
// token set changes (removal/rename = major, addition = minor).
//
// Exits 0 on success, 1 on any error.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const TOKENS_DIR = join(ROOT, 'electron-renderer/tokens/components');
const OUT_DIR = join(ROOT, 'docs/theme-api');

// Ordered so the README lists groups in a sensible reading order.
const GROUPS = [
  { file: 'shell.css', group: 'shell', md: 'shell.md', title: 'Shell' },
  { file: 'panels.css', group: 'panels', md: 'panels.md', title: 'Panels' },
  { file: 'ui.css', group: 'primitives', md: 'primitives.md', title: 'Primitives' },
  { file: 'style-panel.css', group: 'style-panel', md: 'style-panel.md', title: 'Style panel' },
];

function extractFirstVar(cssValue) {
  let ref = '';
  valueParser(cssValue).walk((node) => {
    if (!ref && node.type === 'function' && node.value === 'var') {
      const word = node.nodes.find((n) => n.type === 'word');
      if (word) ref = `var(${word.value})`;
    }
  });
  return ref;
}

function parseGroup(entry) {
  const cssPath = join(TOKENS_DIR, entry.file);
  const source = readFileSync(cssPath, 'utf8');
  const relPath = relative(ROOT, cssPath);
  const root = postcss.parse(source, { from: cssPath });
  const tokens = [];

  root.walkRules(':root', (rule) => {
    const nodes = rule.nodes;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.type !== 'decl' || !node.prop.startsWith('--')) continue;

      let description = '';
      if (i > 0) {
        const prev = nodes[i - 1];
        if (prev.type === 'comment') {
          const text = prev.text.trim();
          // Skip section-header comments (contain ── divider chars).
          if (!text.includes('──')) description = text;
        }
      }

      tokens.push({
        name: node.prop,
        value: node.value,
        semanticRef: extractFirstVar(node.value),
        description,
        source: relPath,
        line: node.source.start.line,
        group: entry.group,
      });
    }
  });

  return tokens;
}

function nextVersion(existing, currentNames) {
  if (!existing) return '1.0.0';
  const prevNames = new Set(existing.tokens.map((t) => t.name));
  const currNames = new Set(currentNames);
  const removed = [...prevNames].filter((n) => !currNames.has(n));
  if (removed.length > 0) {
    const [major] = existing.version.split('.').map(Number);
    return `${major + 1}.0.0`;
  }
  const added = [...currNames].filter((n) => !prevNames.has(n));
  if (added.length > 0) {
    const [major, minor] = existing.version.split('.').map(Number);
    return `${major}.${minor + 1}.0`;
  }
  return existing.version;
}

function mdTable(tokens) {
  const header = '| Token | Default value | Semantic reference | Description |';
  const sep = '| ----- | ------------- | ------------------ | ----------- |';
  const rows = tokens.map(
    (t) => `| \`${t.name}\` | \`${t.value}\` | \`${t.semanticRef}\` | ${t.description} |`
  );
  return [header, sep, ...rows].join('\n');
}

// ── main ────────────────────────────────────────────────────────────────────

mkdirSync(OUT_DIR, { recursive: true });

const allTokens = GROUPS.flatMap(parseGroup);

// Version bump logic against the existing manifest (if any).
const jsonPath = join(OUT_DIR, 'tokens.json');
let existing = null;
if (existsSync(jsonPath)) {
  try {
    existing = JSON.parse(readFileSync(jsonPath, 'utf8'));
  } catch {
    // Treat a corrupt file as absent.
  }
}

const version = nextVersion(existing, allTokens.map((t) => t.name));
const manifest = { version, tokens: allTokens };
writeFileSync(jsonPath, JSON.stringify(manifest, null, 2) + '\n');

// Per-group Markdown tables.
for (const entry of GROUPS) {
  const groupTokens = allTokens.filter((t) => t.group === entry.group);
  const content = `# ${entry.title} tokens\n\n${mdTable(groupTokens)}\n`;
  writeFileSync(join(OUT_DIR, entry.md), content);
}

// README index.
const indexLines = GROUPS.map((e) => {
  const count = allTokens.filter((t) => t.group === e.group).length;
  return `- [${e.title}](./${e.md}) — ${count} token${count === 1 ? '' : 's'}`;
});
const readme = [
  '# Theme API',
  '',
  `**${allTokens.length} tokens** across ${GROUPS.length} groups.`,
  '',
  ...indexLines,
  '',
].join('\n');
writeFileSync(join(OUT_DIR, 'README.md'), readme);

console.log(`docs/theme-api/ — ${allTokens.length} tokens, version ${version}`);
