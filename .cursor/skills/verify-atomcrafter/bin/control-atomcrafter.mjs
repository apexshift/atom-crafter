#!/usr/bin/env node
// Drives one disposable Atom Crafter window. Never attaches to an instance it did not start.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEBUG_PORT = 9223;
const VITE_PORT = 5174;
const VITE_URL = `http://localhost:${VITE_PORT}`;
const READY_BUTTON = 'Open Project…';
const EDITOR_BUTTON = 'Keyboard Shortcuts';

const here = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(here, '..');
const repoRoot = path.resolve(skillRoot, '../../..');
const runDir = path.join(skillRoot, '.run');
const sessionPath = path.join(runDir, 'session.json');
const userData = path.join(runDir, 'user-data');
const siteDir = path.join(runDir, 'site');
const recordingPath = path.join(runDir, 'recording.json');
const RECORD_FPS = 10;

function die(message, code = 1) {
  process.stderr.write(`${message}\n`);
  process.exit(code);
}

function readSession() {
  if (!fs.existsSync(sessionPath)) return null;
  return JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
}

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' }, () => {
      socket.end();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

function pageTarget(list) {
  return list.find((target) => {
    return target.type === 'page'
      && typeof target.url === 'string'
      && target.url.startsWith(VITE_URL)
      && typeof target.webSocketDebuggerUrl === 'string';
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.next = 0;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id || !this.pending.has(message.id)) return;
      const { resolve, reject } = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    });
  }

  send(method, params = {}) {
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function connectTarget() {
  const list = await fetchJson(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
  const target = pageTarget(list);
  if (!target) return null;
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await once(ws, 'open');
  const cdp = new Cdp(ws);
  await cdp.send('Accessibility.enable');
  await cdp.send('DOM.enable');
  return { cdp, target };
}

function axRole(node) {
  return node.role?.value ?? '';
}

function axName(node) {
  return node.name?.value ?? '';
}

async function axTree(cdp) {
  const result = await cdp.send('Accessibility.getFullAXTree');
  return treeOrder(result.nodes ?? []);
}

function treeOrder(nodes) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const childIds = new Set(nodes.flatMap((node) => node.childIds ?? []));
  const ordered = [];
  const walk = (node) => {
    ordered.push(node);
    for (const childId of node.childIds ?? []) {
      const child = byId.get(childId);
      if (child) walk(child);
    }
  };
  for (const node of nodes) if (!childIds.has(node.nodeId)) walk(node);
  return ordered;
}

function flatten(nodes) {
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const childIds = new Set(nodes.flatMap((node) => node.childIds ?? []));
  const roots = nodes.filter((node) => !childIds.has(node.nodeId));
  const lines = [];
  const walk = (node, depth) => {
    const role = axRole(node);
    const name = axName(node);
    if (role !== 'none' && role !== 'InlineTextBox' && role !== 'generic') {
      const props = (node.properties ?? [])
        .map((prop) => {
          const value = prop.value?.value;
          if (value === undefined || value === false || value === 'false') return '';
          return `${prop.name}=${JSON.stringify(value)}`;
        })
        .filter(Boolean)
        .join(' ');
      lines.push(`${'  '.repeat(depth)}${role}${name ? ` ${JSON.stringify(name)}` : ''}${props ? ` ${props}` : ''}`);
    }
    for (const childId of node.childIds ?? []) {
      const child = byId.get(childId);
      if (child) walk(child, depth + 1);
    }
  };
  for (const root of roots) walk(root, 0);
  return lines;
}

function findNodes(nodes, role, name) {
  return nodes.filter((node) => axRole(node) === role && axName(node) === name);
}

async function objectIdFor(cdp, node) {
  const backendNodeId = node.backendDOMNodeId;
  if (!backendNodeId) die(`The ${axRole(node)} named ${JSON.stringify(axName(node))} has no DOM node.`);
  const resolved = await cdp.send('DOM.resolveNode', { backendNodeId });
  const objectId = resolved.object?.objectId;
  if (!objectId) die(`The ${axRole(node)} named ${JSON.stringify(axName(node))} could not be resolved to a DOM node.`);
  return objectId;
}

async function setValue(cdp, node, value) {
  const objectId = await objectIdFor(cdp, node);
  // Prefer the HTMLInputElement / HTMLTextAreaElement value setter so React
  // controlled fields (selector draft, etc.) see the same path as typing.
  await cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: `function (next) {
      this.focus();
      if (this.isContentEditable) {
        this.textContent = next;
        this.dispatchEvent(new InputEvent('input', { bubbles: true, data: next, inputType: 'insertReplacementText' }));
        return;
      }
      const proto = this instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(this, next);
      else this.value = next;
      this.dispatchEvent(new InputEvent('input', { bubbles: true, data: next, inputType: 'insertReplacementText' }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }`,
    arguments: [{ value }],
  });
}

async function clickNode(cdp, node, shift, button, dbl, meta, alt) {
  const objectId = await objectIdFor(cdp, node);
  await cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: `function (shiftKey, button, dbl, metaKey, altKey) {
      if (typeof this.focus === "function") this.focus();
      if (button === 'right') {
        const rect = this.getBoundingClientRect();
        this.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + 12,
          clientY: rect.top + 8,
        }));
        return;
      }
      if (dbl) {
        this.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, shiftKey: !!shiftKey, metaKey: !!metaKey, altKey: !!altKey }));
        return;
      }
      if (shiftKey || metaKey || altKey) {
        this.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: !!shiftKey, metaKey: !!metaKey, altKey: !!altKey }));
        return;
      }
      this.click();
    }`,
    arguments: [
      { value: shift === true },
      { value: button ?? 'left' },
      { value: dbl === true },
      { value: meta === true },
      { value: alt === true },
    ],
  });
}

function artifactPath(flagValue) {
  return path.resolve(skillRoot, flagValue);
}

function flag(argv, name) {
  const index = argv.indexOf(name);
  if (index === -1 || argv[index + 1] === undefined) die(`Missing a value after ${name}.`);
  return argv[index + 1];
}

function optionalFlag(argv, name) {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  if (argv[index + 1] === undefined) die(`Missing a value after ${name}.`);
  return argv[index + 1];
}

/** Pick one AX match. With `--index N` (1-based tree order), allow duplicates. */
function pickNode(matches, role, name, indexFlag) {
  if (indexFlag !== undefined) {
    const index = Number(indexFlag);
    if (!Number.isInteger(index) || index < 1) {
      die(`--index must be a 1-based integer. Got ${JSON.stringify(indexFlag)}.`);
    }
    if (matches.length < index) {
      die(`Expected at least ${index} ${role} named ${JSON.stringify(name)}. Found ${matches.length}.`);
    }
    return matches[index - 1];
  }
  if (matches.length !== 1) {
    die(`Expected one ${role} named ${JSON.stringify(name)}. Found ${matches.length}. Run snapshot and use the printed name.`);
  }
  return matches[0];
}

function killGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // The process was already gone.
    }
  }
}

async function stopPid(pid) {
  if (!alive(pid)) return;
  killGroup(pid, 'SIGTERM');
  for (let i = 0; i < 20; i += 1) {
    if (!alive(pid)) return;
    await sleep(250);
  }
  killGroup(pid, 'SIGKILL');
}

async function cleanup() {
  await stopRecording({ quiet: true });
  const session = readSession();
  if (session) {
    await stopPid(session.electronPid);
    await stopPid(session.vitePid);
  }
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(siteDir, { recursive: true, force: true });
  fs.rmSync(sessionPath, { force: true });
  process.stdout.write('Cleaned up the verification window, its user-data directory, and the generated site. Artifacts were left in place.\n');
}

function requireOwnInstance() {
  const session = readSession();
  if (!session) {
    die('No verification instance is recorded. Run launch. Do not attach to an Atom Crafter window you did not start.');
  }
  if (!alive(session.vitePid) || !alive(session.electronPid)) {
    die(`The recorded verification processes are not running. Run cleanup, then launch. Do not reuse port ${DEBUG_PORT} if something else is listening.`);
  }
  return session;
}

async function doctor() {
  const session = requireOwnInstance();
  let version;
  let target = null;
  let welcome = false;
  let editor = false;
  try {
    version = await fetchJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const connected = await connectTarget();
    if (connected) {
      target = { url: connected.target.url, title: connected.target.title };
      const nodes = await axTree(connected.cdp);
      welcome = findNodes(nodes, 'button', READY_BUTTON).length === 1;
      editor = findNodes(nodes, 'button', EDITOR_BUTTON).length === 1;
      connected.cdp.close();
    }
  } catch (error) {
    die(`Debug port ${DEBUG_PORT} did not answer for the instance this run started. ${error.message}. Run cleanup if the window is gone.`);
  }
  if (!target) {
    die(`Port ${DEBUG_PORT} is open but no page is loaded from ${VITE_URL}. Wait for launch to finish, or run cleanup. Do not drive a different window.`);
  }
  const report = {
    ok: true,
    product: 'Atom Crafter',
    windowTitle: 'AtomCrafter',
    viteUrl: VITE_URL,
    debugPort: DEBUG_PORT,
    userData: session.userData,
    browser: version.Browser ?? null,
    target,
    welcomeButton: welcome,
    editorButton: editor,
    siteDir,
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

async function withPage(run) {
  requireOwnInstance();
  const connected = await connectTarget();
  if (!connected) die(`No page at ${VITE_URL} on port ${DEBUG_PORT}. Run doctor.`);
  try {
    return await run(connected.cdp, connected.target);
  } finally {
    connected.cdp.close();
  }
}

async function launch() {
  if (typeof WebSocket !== 'function') {
    die('This Node has no global WebSocket. Use Node 22 or newer to run the control CLI.');
  }
  const existing = readSession();
  if (existing && (alive(existing.vitePid) || alive(existing.electronPid))) {
    die('A verification instance is already running. Run doctor to use it, or cleanup before launch. Refusing to start a second window.', 2);
  }
  if (await portOpen(VITE_PORT) || await portOpen(DEBUG_PORT)) {
    die(`Port ${VITE_PORT} or ${DEBUG_PORT} is already accepting connections. Refusing to attach. These ports belong to the verification window. The developer's pnpm dev uses 5173, and pnpm dev:inspect uses 9222. Leave those alone. Run cleanup only for a leftover verification session.`, 2);
  }

  fs.rmSync(runDir, { recursive: true, force: true });
  fs.mkdirSync(userData, { recursive: true });
  const require = createRequire(path.join(repoRoot, 'package.json'));
  const viteBin = path.join(path.dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
  const viteLog = fs.openSync(path.join(runDir, 'vite.log'), 'a');
  const electronLog = fs.openSync(path.join(runDir, 'electron.log'), 'a');
  const vite = spawn(process.execPath, [viteBin, '--port', String(VITE_PORT), '--strictPort'], {
    cwd: repoRoot,
    detached: true,
    stdio: ['ignore', viteLog, viteLog],
  });
  const electron = spawn(process.execPath, [
    path.join(repoRoot, 'scripts', 'dev-electron.mjs'),
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--remote-allow-origins=*',
    `--user-data-dir=${userData}`,
  ], {
    cwd: repoRoot,
    detached: true,
    env: { ...process.env, VITE_DEV_SERVER_URL: VITE_URL },
    stdio: ['ignore', electronLog, electronLog],
  });
  vite.unref();
  electron.unref();
  const session = {
    vitePid: vite.pid,
    electronPid: electron.pid,
    userData,
    debugPort: DEBUG_PORT,
    viteUrl: VITE_URL,
  };
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2));

  const deadline = Date.now() + 180_000;
  let ready = false;
  while (Date.now() < deadline) {
    if (!alive(vite.pid) || !alive(electron.pid)) {
      await cleanup();
      die('Vite or Electron exited before the welcome screen was usable. Read .cursor/skills/verify-atomcrafter/.run/vite.log and electron.log.');
    }
    try {
      const connected = await connectTarget();
      if (connected) {
        const nodes = await axTree(connected.cdp);
        ready = findNodes(nodes, 'button', READY_BUTTON).length === 1;
        connected.cdp.close();
        if (ready) break;
      }
    } catch {
      // The debug port is not open yet. The main-process compile can take a while.
    }
    await sleep(1000);
  }
  if (!ready) {
    await cleanup();
    die(`The window did not show a button named ${JSON.stringify(READY_BUTTON)} within 180 seconds. Launch was torn down.`);
  }
  await doctor();
}

// Minimal 1x1 PNG so Assets can list media under public/ and src/assets/.
const VERIFY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function writeSite() {
  fs.mkdirSync(path.join(siteDir, 'src', 'pages'), { recursive: true });
  fs.mkdirSync(path.join(siteDir, 'src', 'styles'), { recursive: true });
  fs.mkdirSync(path.join(siteDir, 'src', 'assets'), { recursive: true });
  fs.mkdirSync(path.join(siteDir, 'src', 'layouts'), { recursive: true });
  fs.mkdirSync(path.join(siteDir, 'public'), { recursive: true });
  fs.writeFileSync(path.join(siteDir, 'package.json'), `${JSON.stringify({
    name: 'verify-site',
    private: true,
    type: 'module',
    scripts: { dev: 'astro dev' },
    dependencies: { astro: '^5.1.1' },
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(siteDir, 'astro.config.mjs'), `import { defineConfig } from 'astro/config';

export default defineConfig({});
`);
  fs.writeFileSync(path.join(siteDir, 'src', 'styles', 'verify.css'), `html {
  color: #111;
}

:root {
  --verify-ink: #111;
}

.only-in-sheet { color: red; }
`);
  fs.mkdirSync(path.join(siteDir, 'src', 'scripts'), { recursive: true });
  fs.writeFileSync(
    path.join(siteDir, 'src', 'scripts', 'verify-classes.ts'),
    'export function mark(el: Element) { el.classList.add("button-primary") }\n',
  );
  fs.writeFileSync(path.join(siteDir, 'src', 'pages', 'index.astro'), `---
import '../styles/verify.css';
---
<html lang="en">
  <head><title>Verify</title></head>
  <body><h1>Verify</h1></body>
</html>
`);
  fs.writeFileSync(path.join(siteDir, 'public', 'verify-public.png'), VERIFY_PNG);
  fs.writeFileSync(path.join(siteDir, 'src', 'assets', 'verify-src.png'), VERIFY_PNG);
  fs.writeFileSync(path.join(siteDir, 'src', 'layouts', 'VerifyLayout.astro'), `---
---
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Verify</title>
  </head>
  <body>
    <slot />
  </body>
</html>
`);
}

async function waitForButton(name, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const connected = await connectTarget();
      if (connected) {
        const nodes = await axTree(connected.cdp);
        const ready = findNodes(nodes, 'button', name).length === 1;
        connected.cdp.close();
        if (ready) return true;
      }
    } catch {
      // The page is reloading and the debug socket drops.
    }
    await sleep(1000);
  }
  return false;
}

async function openSite() {
  requireOwnInstance();
  writeSite();
  fs.writeFileSync(path.join(userData, 'dev-reopen.json'), `${JSON.stringify({ path: siteDir })}\n`);
  try {
    await withPage(async (cdp) => {
      await cdp.send('Page.reload', { ignoreCache: false });
    });
  } catch {
    // Reload closes the page socket. The next poll attaches to the new page.
  }
  const ready = await waitForButton(EDITOR_BUTTON, 120_000);
  if (!ready) {
    die(`The window did not show a button named ${JSON.stringify(EDITOR_BUTTON)} within 120 seconds. The generated site is ${siteDir}. Run doctor, or cleanup if the window is gone.`);
  }
  await doctor();
}

async function snapshot(argv) {
  const out = artifactPath(flag(argv, '--path'));
  if (!argv.includes('--aria')) die('snapshot requires --aria. The proof is the accessibility tree, not a DOM dump.');
  await withPage(async (cdp, target) => {
    const lines = [
      `title ${JSON.stringify(target.title ?? '')}`,
      `url ${JSON.stringify(target.url ?? '')}`,
      ...flatten(await axTree(cdp)),
    ];
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${lines.join('\n')}\n`);
    process.stdout.write(`${out}\n`);
  });
}

async function screenshot(argv) {
  const out = artifactPath(flag(argv, '--path'));
  const scheme = optionalFlag(argv, '--color-scheme');
  await withPage(async (cdp) => {
    if (scheme === 'dark' || scheme === 'light') {
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value: scheme }],
      });
      await sleep(200);
    }
    const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(result.data, 'base64'));
    process.stdout.write(`${out}\n`);
    if (scheme === 'dark' || scheme === 'light') {
      await cdp.send('Emulation.setEmulatedMedia', { features: [] });
    }
  });
}

function readRecording() {
  if (!fs.existsSync(recordingPath)) return null;
  return JSON.parse(fs.readFileSync(recordingPath, 'utf8'));
}

async function startRecording(argv) {
  requireOwnInstance();
  const out = artifactPath(flag(argv, '--path'));
  const running = readRecording();
  if (running && alive(running.pid)) die(`A recording is already running into ${running.out}. Run browser record stop first.`);
  fs.rmSync(recordingPath, { force: true });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const log = fs.openSync(path.join(runDir, 'record.log'), 'w');
  const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), 'record-worker', out], {
    detached: true,
    stdio: ['ignore', log, log],
  });
  worker.unref();
  for (let i = 0; i < 40; i += 1) {
    if (readRecording()?.pid === worker.pid) {
      process.stdout.write(`recording ${out}\n`);
      return;
    }
    if (!alive(worker.pid)) break;
    await sleep(250);
  }
  await stopPid(worker.pid);
  die(`The recorder did not start. See ${path.join(runDir, 'record.log')}.`);
}

async function stopRecording({ quiet = false } = {}) {
  const running = readRecording();
  if (!running) {
    if (!quiet) die('No recording is running.');
    return;
  }
  if (alive(running.pid)) process.kill(running.pid, 'SIGTERM');
  for (let i = 0; i < 120 && alive(running.pid); i += 1) await sleep(250);
  if (alive(running.pid)) process.kill(running.pid, 'SIGKILL');
  fs.rmSync(recordingPath, { force: true });
  if (quiet) return;
  const size = fs.existsSync(running.out) ? fs.statSync(running.out).size : 0;
  if (size === 0) die(`The recording at ${running.out} is empty. See ${path.join(runDir, 'record.log')}.`);
  process.stdout.write(`${running.out}\n`);
  if (process.platform === 'darwin') spawn('open', [running.out], { detached: true, stdio: 'ignore' }).unref();
}

async function recordWorker(out) {
  const connected = await connectTarget();
  if (!connected) die(`No page at ${VITE_URL} on port ${DEBUG_PORT}.`);
  const { cdp } = connected;
  const ffmpeg = spawn('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(RECORD_FPS), '-i', '-',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    out,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  ffmpeg.on('error', (error) => die(`ffmpeg did not start: ${error.message}. Install it with brew install ffmpeg.`));
  let latest = null;
  cdp.ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.method !== 'Page.screencastFrame') return;
    latest = Buffer.from(message.params.data, 'base64');
    void cdp.send('Page.screencastFrameAck', { sessionId: message.params.sessionId }).catch(() => {});
  });
  await cdp.send('Page.enable');
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90 });
  const tick = setInterval(() => { if (latest) ffmpeg.stdin.write(latest); }, 1000 / RECORD_FPS);
  fs.writeFileSync(recordingPath, JSON.stringify({ pid: process.pid, out }));
  await once(process, 'SIGTERM');
  clearInterval(tick);
  await cdp.send('Page.stopScreencast').catch(() => {});
  cdp.close();
  ffmpeg.stdin.end();
  await once(ffmpeg, 'exit');
  process.exit(0);
}

async function click(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  const indexFlag = optionalFlag(argv, '--index');
  const shift = argv.includes('--shift');
  const meta = argv.includes('--meta');
  const alt = argv.includes('--alt');
  const dbl = argv.includes('--double');
  const button = argv.includes('--button') ? flag(argv, '--button') : 'left';
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    const node = pickNode(matches, role, name, indexFlag);
    await clickNode(cdp, node, shift, button, dbl, meta, alt);
    process.stdout.write(`clicked ${role} ${JSON.stringify(name)}${indexFlag ? ` --index ${indexFlag}` : ''}${shift ? ' --shift' : ''}${meta ? ' --meta' : ''}${alt ? ' --alt' : ''}${dbl ? ' --double' : ''}\n`);
  });
}

async function fill(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  const value = flag(argv, '--value');
  const indexFlag = optionalFlag(argv, '--index');
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    const node = pickNode(matches, role, name, indexFlag);
    await setValue(cdp, node, value);
    process.stdout.write(`filled ${role} ${JSON.stringify(name)}${indexFlag ? ` --index ${indexFlag}` : ''}\n`);
  });
}

const KEY_EVENT = {
  Enter: { code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' },
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 },
  Tab: { code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 },
  Backspace: { code: 'Backspace', windowsVirtualKeyCode: 8, nativeVirtualKeyCode: 8 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40, nativeVirtualKeyCode: 40 },
  ArrowUp: { code: 'ArrowUp', windowsVirtualKeyCode: 38, nativeVirtualKeyCode: 38 },
  ArrowLeft: { code: 'ArrowLeft', windowsVirtualKeyCode: 37, nativeVirtualKeyCode: 37 },
  ArrowRight: { code: 'ArrowRight', windowsVirtualKeyCode: 39, nativeVirtualKeyCode: 39 },
  Home: { code: 'Home', windowsVirtualKeyCode: 36, nativeVirtualKeyCode: 36 },
  End: { code: 'End', windowsVirtualKeyCode: 35, nativeVirtualKeyCode: 35 },
  '-': { code: 'Minus', windowsVirtualKeyCode: 189, nativeVirtualKeyCode: 189, text: '-' },
  Minus: { code: 'Minus', windowsVirtualKeyCode: 189, nativeVirtualKeyCode: 189, text: '-' },
};

async function wheel(argv) {
  const x = Number(flag(argv, '--x'));
  const y = Number(flag(argv, '--y'));
  const delta = Number(flag(argv, '--delta') ?? '0');
  const deltaX = Number(flag(argv, '--delta-x') ?? '0');
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(delta) || !Number.isFinite(deltaX)) {
    die('--x, --y, and --delta or --delta-x must be numbers.');
  }
  await withPage(async (cdp) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX, deltaY: delta });
    process.stdout.write(`wheeled ${x},${y} by ${deltaX},${delta}\n`);
  });
}

async function boxCenter(cdp, node) {
  const objectId = await objectIdFor(cdp, node);
  const box = await cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: 'function () { const r = this.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }',
    returnByValue: true,
  });
  return box.result.value;
}

async function hover(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  const indexFlag = optionalFlag(argv, '--index');
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    const node = pickNode(matches, role, name, indexFlag);
    const { x, y } = await boxCenter(cdp, node);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    process.stdout.write(`hovered ${role} ${JSON.stringify(name)}\n`);
  });
}

async function drag(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  const dx = Number(flag(argv, '--dx'));
  const dy = Number(flag(argv, '--dy'));
  const indexFlag = optionalFlag(argv, '--index');
  const shot = optionalFlag(argv, '--path');
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) die('--dx and --dy must be numbers.');
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    const node = pickNode(matches, role, name, indexFlag);
    const { x, y } = await boxCenter(cdp, node);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    const steps = 12;
    for (let i = 1; i <= steps; i += 1) {
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: x + (dx * i) / steps,
        y: y + (dy * i) / steps,
        button: 'left',
        buttons: 1,
      });
      await sleep(16);
    }
    if (shot) {
      const out = artifactPath(shot);
      const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(result.data, 'base64'));
      process.stdout.write(`${out}\n`);
    }
    await cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: x + dx,
      y: y + dy,
      button: 'left',
      clickCount: 1,
    });
    process.stdout.write(`dragged ${role} ${JSON.stringify(name)} by ${dx},${dy}\n`);
  });
}

async function move(argv) {
  const x = Number(flag(argv, '--x'));
  const y = Number(flag(argv, '--y'));
  if (!Number.isFinite(x) || !Number.isFinite(y)) die('--x and --y must be numbers.');
  await withPage(async (cdp) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    process.stdout.write(`moved ${x},${y}\n`);
  });
}

async function press(argv) {
  const combo = flag(argv, '--key');
  const parts = combo.split('+');
  const key = parts.pop();
  const modifiers = parts;
  let bit = 0;
  for (const modifier of modifiers) {
    if (modifier === 'Alt') bit |= 1;
    else if (modifier === 'Control') bit |= 2;
    else if (modifier === 'Meta') bit |= 4;
    else if (modifier === 'Shift') bit |= 8;
    else die(`Unknown modifier ${JSON.stringify(modifier)} in ${JSON.stringify(combo)}. Use Alt, Control, Meta, and Shift.`);
  }
  const known = KEY_EVENT[key];
  // Named keys need code + virtual key codes. A bare `key: "Enter"` often never
  // reaches React onKeyDown handlers (selector draft commit, Escape dismiss).
  await withPage(async (cdp) => {
    for (const type of ['keyDown', 'keyUp']) {
      const event = {
        type,
        modifiers: bit,
        key,
        code: known?.code ?? (key.length === 1 ? `Key${key.toUpperCase()}` : key),
        windowsVirtualKeyCode: known?.windowsVirtualKeyCode,
        nativeVirtualKeyCode: known?.nativeVirtualKeyCode,
        text: type === 'keyDown' && modifiers.length === 0
          ? (known?.text ?? (key.length === 1 ? key : undefined))
          : undefined,
      };
      await cdp.send('Input.dispatchKeyEvent', event);
    }
    process.stdout.write(`pressed ${JSON.stringify(combo)}\n`);
  });
}

const [command, sub, ...rest] = process.argv.slice(2);
const usage = `Usage:
  control-atomcrafter launch
  control-atomcrafter doctor
  control-atomcrafter open
  control-atomcrafter cleanup
  control-atomcrafter browser snapshot --aria --path <file>
  control-atomcrafter browser screenshot --path <file> [--color-scheme dark|light]
  control-atomcrafter browser click --role <role> --name <name> [--index <n>] [--shift] [--meta] [--alt] [--double]
  control-atomcrafter browser fill --role <role> --name <name> --value <text> [--index <n>]
  control-atomcrafter browser press --key <key>
  control-atomcrafter browser hover --role <role> --name <name> [--index <n>]
  control-atomcrafter browser drag --role <role> --name <name> --dx <px> --dy <px> [--index <n>] [--path <file.png>]
  control-atomcrafter browser move --x <px> --y <px>
  control-atomcrafter browser wheel --x <px> --y <px> [--delta <py>] [--delta-x <px>]
  control-atomcrafter browser record start --path <file.mp4>
  control-atomcrafter browser record stop`;

if (command === 'launch') await launch();
else if (command === 'doctor') await doctor();
else if (command === 'open') await openSite();
else if (command === 'cleanup') await cleanup();
else if (command === 'browser' && sub === 'snapshot') await snapshot(rest);
else if (command === 'browser' && sub === 'screenshot') await screenshot(rest);
else if (command === 'browser' && sub === 'click') await click(rest);
else if (command === 'browser' && sub === 'fill') await fill(rest);
else if (command === 'browser' && sub === 'press') await press(rest);
else if (command === 'browser' && sub === 'hover') await hover(rest);
else if (command === 'browser' && sub === 'drag') await drag(rest);
else if (command === 'browser' && sub === 'move') await move(rest);
else if (command === 'browser' && sub === 'wheel') await wheel(rest);
else if (command === 'browser' && sub === 'record' && rest[0] === 'start') await startRecording(rest.slice(1));
else if (command === 'browser' && sub === 'record' && rest[0] === 'stop') await stopRecording();
else if (command === 'record-worker' && sub) await recordWorker(sub);
else die(usage);
