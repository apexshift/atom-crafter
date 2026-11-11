// @vitest-environment node
// Everything the app asks for, against everything that answers.
// Ported from test/bridge.js

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const walk = (dir: string, test: (name: string) => boolean, out: string[] = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, test, out);
    else if (test(entry.name)) out.push(full);
  }
  return out;
};

const sources = walk(path.join(root, 'src'), (name) => /\.(jsx?|tsx?)$/.test(name));
const used = new Map<string, string[]>();
for (const file of sources) {
  const text = fs.readFileSync(file, 'utf8');
  const record = (key: string) => {
    if (!used.has(key)) used.set(key, []);
    const where = path.relative(root, file);
    if (!used.get(key)!.includes(where)) used.get(key)!.push(where);
  };
  for (const m of text.matchAll(/\bipc\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g)) {
    record(`${m[1]}.${m[2]}`);
  }
  if (/\bipc\.platform\b/.test(text)) record('platform');
}

const preload = fs.readFileSync(path.join(root, 'electron', 'preload.ts'), 'utf8');
const exposed = new Set<string>();
const bridgeStart = preload.indexOf('contextBridge.exposeInMainWorld');
const bridgeText = preload.slice(bridgeStart);
for (const m of bridgeText.matchAll(/^\s{4}([A-Za-z_$][\w$]*)\s*:/gm)) exposed.add(m[1]);
// Typed channels are wired through `relay(...)` in a const spread into the bridge.
for (const m of preload.matchAll(/^\s+([A-Za-z_$][\w$]*)\s*:\s*relay\(/gm)) exposed.add(m[1]);

const ipcText = fs.readFileSync(path.join(root, 'src', 'ipc', 'ipc.ts'), 'utf8');
const ipcObj = ipcText.slice(ipcText.indexOf('export const ipc ='));

// Preload method names that a wrapper actually forwards to (not `typeof` checks).
const bridgeCalls = new Set<string>();
for (const m of ipcObj.matchAll(/(?<!typeof )window\.bridge\??\.([A-Za-z_$][\w$]*)/g)) bridgeCalls.add(m[1]);

// Namespaced seam keys the renderer is allowed to call (`page.write`, `platform`).
const seamKeys = new Set<string>();
let domain: string | null = null;
for (const line of ipcObj.split('\n')) {
  const ns = line.match(/^  ([A-Za-z_$][\w$]*): \{/);
  if (ns) {
    domain = ns[1];
    continue;
  }
  const getter = line.match(/^  get ([A-Za-z_$][\w$]*)\(/);
  if (getter) {
    seamKeys.add(getter[1]);
    domain = null;
    continue;
  }
  const method = line.match(/^    ([A-Za-z_$][\w$]*)\s*:/);
  if (method && domain) seamKeys.add(`${domain}.${method[1]}`);
}

const main = fs.readFileSync(path.join(root, 'electron', 'main.ts'), 'utf8');
const handled = new Set<string>();
const mainSide = [main];
// Main imports its capability modules (`./styles.ts`, `./git/git.ts`). Try
// the captured id as written, then with each extension.
for (const m of main.matchAll(/\bfrom\s+'\.\/([\w./-]+)'/g)) {
  const id = m[1];
  const stem = id.replace(/\.(?:js|ts)$/, '');
  let loaded = false;
  for (const cand of [id, `${stem}.ts`, `${stem}.js`, stem]) {
    try {
      mainSide.push(fs.readFileSync(path.join(root, 'electron', cand), 'utf8'));
      loaded = true;
      break;
    } catch {
      /* try next */
    }
  }
  if (!loaded) {
    /* not a file of ours */
  }
}
for (const text of mainSide) {
  // `ipcMain.handle(...)` or the channel-typed `handle(...)` from electron/ipcHandle.ts.
  for (const m of text.matchAll(/(?:ipcMain\.handle|(?<![.\w])handle)\(\s*['"]([^'"]+)['"]/g)) handled.add(m[1]);
}

const channels = new Map<string, string>();
for (const m of preload.matchAll(/^\s+([A-Za-z_$][\w$]*)\s*:\s*(?:invoke|relay)\(\s*['"]([^'"]+)['"]/gm)) {
  channels.set(m[1], m[2]);
}

const stripComments = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (/^\s*\/\//.test(line) ? '' : line))
    .join('\n');

const propsPassed = (text: string, from: number) => {
  let depth = 0;
  let quote: string | null = null;
  let head = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote && text[i - 1] !== '\\') quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      continue;
    }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0 && (c === '>' || (c === '/' && text[i + 1] === '>'))) break;
    if (depth === 0) head += c;
  }
  return [...head.matchAll(/(?:^|\s)([a-zA-Z_$][\w$]*)=/g)].map((m) => m[1]);
};

const propsDeclared = (base: string) => {
  // Import specifiers often keep a .js/.jsx extension after a .ts/.tsx rename
  // (bundler resolution). Strip that before trying real on-disk extensions.
  const stem = base.replace(/\.(jsx|tsx|js|ts)$/, '');
  for (const ext of ['.tsx', '.jsx', '.ts', '.js', '']) {
    const file = stem + ext;
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) continue;
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    // Optional `: Props` after the destructuring — TypeScript parameter types.
    const typedClose = String.raw`\}\s*(?::\s*[\w$.<>,\s|&[\]]+)?\s*\)`;
    // A default export that takes a bare `props` can't be read here — say so,
    // rather than falling back to whichever inner function destructures first.
    if (/export default function\s+[\w$]*\s*(?:<[^>]*>)?\s*\(\s*[\w$]+\s*[:)]/.test(text)) return null;
    const m =
      text.match(new RegExp(String.raw`export default function\s+[\w$]*\s*\(\s*\{([\s\S]*?)${typedClose}`)) ||
      text.match(new RegExp(String.raw`function\s+[\w$]+\(\s*\{([\s\S]*?)${typedClose}\s*\{`));
    if (!m || m[1].includes('...')) return null;
    return new Set([...m[1].matchAll(/(?:^|,|\s)([a-zA-Z_$][\w$]*)\s*(?=[,:=}]|$)/g)].map((x) => x[1]));
  }
  return null;
};

describe('bridge — everything the app asks for, against everything that answers', () => {
  test('what the renderer calls is on the seam, and each method has a handler', () => {
    expect(exposed.size > 20, ['the preload exposes something', `${exposed.size}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    expect(used.size > 20, ['the renderer calls something', `${used.size}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    for (const [method, files] of [...used].sort()) {
      expect(seamKeys.has(method), [`ipc.${method} exists on the seam`, `called from ${files.join(', ')} — add it to src/ipc.ts`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }

    expect(channels.size > 20, ['the preload wires channels the handler check can see', `${channels.size}`].join('\n    ')).toBe(true);
    for (const [method, channel] of [...channels].sort()) {
      expect(handled.has(channel), [`${method} has a handler for ${channel}`, `electron/preload.ts invokes '${channel}', which no ipcMain.handle registers`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('every method on the preload has a wrapper in ipc.ts', () => {
    expect(bridgeCalls.size > 20, ['ipc.ts wraps something', `${bridgeCalls.size}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);

    for (const method of [...exposed].sort()) {
      expect(bridgeCalls.has(method), [`window.bridge.${method} has a corresponding wrapper in src/ipc.ts`, `electron/preload.ts exposes ${method}, which no wrapper in ipc.ts calls`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('every window.bridge call in ipc.ts is exposed on the preload', () => {
    for (const method of [...bridgeCalls].sort()) {
      expect(exposed.has(method), [`window.bridge.${method} is on the preload`, `src/ipc.ts calls window.bridge.${method}, which electron/preload.ts never exposes`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  // Standing allowlist from map #69: raw window.bridge only in the seam files.
  // Test fixtures may still mention window.bridge when asserting the seam.
  test('no raw window.bridge outside the ipc seam files', () => {
    const allow = new Set([
      path.join(root, 'src', 'ipc', 'ipc.ts'),
      path.join(root, 'src', 'ipc', 'ipcFake.ts'),
      path.join(root, 'src', 'global.d.ts'),
      path.join(root, 'src', 'ipc', 'welcomeBridge.ts'),
      path.join(root, 'src', 'catalogue', 'main.tsx'),
    ]);
    const leaks: string[] = [];
    for (const file of sources) {
      if (allow.has(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (!/\bwindow\.bridge\b/.test(text)) continue;
      leaks.push(path.relative(root, file));
    }
    expect(
      leaks,
      [
        'renderer code reaches the bridge only through src/ipc.ts',
        leaks.length ? `raw window.bridge in:\n      ${leaks.join('\n      ')}` : '',
      ]
        .filter(Boolean)
        .join('\n    ')
    ).toEqual([]);
  });

  test('what the app hands its panels', () => {
    let wired = 0;
    for (const file of sources) {
      if (!/\.(jsx|tsx)$/.test(file)) continue;
      const text = stripComments(fs.readFileSync(file, 'utf8'));
      const imported = new Map<string, string>();
      for (const m of text.matchAll(/^import\s+([A-Za-z_$][\w$]*)\s+from\s+'(\.[^']+)';/gm)) {
        imported.set(m[1], path.resolve(path.dirname(file), m[2]));
      }
      for (const m of text.matchAll(/<([A-Z][\w$]*)[\s>]/g)) {
        const target = imported.get(m[1]);
        if (!target) continue;
        const declared = propsDeclared(target);
        if (!declared) continue;
        const where = `${path.relative(root, file)}:${text.slice(0, m.index).split('\n').length}`;
        for (const prop of propsPassed(text, m.index! + m[0].length - 1)) {
          if (prop === 'key' || prop === 'ref') continue;
          wired++;
          expect(declared.has(prop), [`<${m[1]} ${prop}> is a prop it takes`, `${where} passes ${prop}, which ${path.relative(root, target)} never reads — it goes nowhere`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
        }
      }
    }
    expect(wired > 100, ['the panels are wired to something', `${wired} props`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
  });
});
