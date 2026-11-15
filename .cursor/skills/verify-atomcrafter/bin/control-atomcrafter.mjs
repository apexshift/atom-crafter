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

const here = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(here, '..');
const repoRoot = path.resolve(skillRoot, '../../..');
const runDir = path.join(skillRoot, '.run');
const sessionPath = path.join(runDir, 'session.json');
const userData = path.join(runDir, 'user-data');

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
  return result.nodes ?? [];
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

async function clickNode(cdp, node) {
  const backendNodeId = node.backendDOMNodeId;
  if (!backendNodeId) die(`The ${axRole(node)} named ${JSON.stringify(axName(node))} has no DOM node to click.`);
  const model = await cdp.send('DOM.getBoxModel', { backendNodeId });
  const quad = model.model?.content;
  if (!quad || quad.length < 6) die(`The ${axRole(node)} named ${JSON.stringify(axName(node))} has no box on screen.`);
  const x = (quad[0] + quad[2]) / 2;
  const y = (quad[1] + quad[5]) / 2;
  for (const type of ['mousePressed', 'mouseReleased']) {
    await cdp.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: 'left',
      clickCount: 1,
    });
  }
}

function artifactPath(flagValue) {
  return path.resolve(skillRoot, flagValue);
}

function flag(argv, name) {
  const index = argv.indexOf(name);
  if (index === -1 || !argv[index + 1]) die(`Missing a value after ${name}.`);
  return argv[index + 1];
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
  const session = readSession();
  if (session) {
    await stopPid(session.electronPid);
    await stopPid(session.vitePid);
  }
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(sessionPath, { force: true });
  process.stdout.write('Cleaned up the verification window and its user-data directory. Artifacts were left in place.\n');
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
  try {
    version = await fetchJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const connected = await connectTarget();
    if (connected) {
      target = { url: connected.target.url, title: connected.target.title };
      const nodes = await axTree(connected.cdp);
      welcome = findNodes(nodes, 'button', READY_BUTTON).length === 1;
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
  await withPage(async (cdp) => {
    const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(result.data, 'base64'));
    process.stdout.write(`${out}\n`);
  });
}

async function click(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    if (matches.length !== 1) {
      die(`Expected one ${role} named ${JSON.stringify(name)}. Found ${matches.length}. Run snapshot and use the printed name.`);
    }
    await clickNode(cdp, matches[0]);
    process.stdout.write(`clicked ${role} ${JSON.stringify(name)}\n`);
  });
}

async function fill(argv) {
  const role = flag(argv, '--role');
  const name = flag(argv, '--name');
  const value = flag(argv, '--value');
  await withPage(async (cdp) => {
    const matches = findNodes(await axTree(cdp), role, name);
    if (matches.length !== 1) {
      die(`Expected one ${role} named ${JSON.stringify(name)}. Found ${matches.length}.`);
    }
    await clickNode(cdp, matches[0]);
    await cdp.send('Input.insertText', { text: value });
    process.stdout.write(`filled ${role} ${JSON.stringify(name)}\n`);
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
  await withPage(async (cdp) => {
    for (const type of ['keyDown', 'keyUp']) {
      await cdp.send('Input.dispatchKeyEvent', {
        type,
        modifiers: bit,
        key,
        text: modifiers.length === 0 && key.length === 1 ? key : undefined,
      });
    }
    process.stdout.write(`pressed ${JSON.stringify(combo)}\n`);
  });
}

const [command, sub, ...rest] = process.argv.slice(2);
const usage = `Usage:
  control-atomcrafter launch
  control-atomcrafter doctor
  control-atomcrafter cleanup
  control-atomcrafter browser snapshot --aria --path <file>
  control-atomcrafter browser screenshot --path <file>
  control-atomcrafter browser click --role <role> --name <name>
  control-atomcrafter browser fill --role <role> --name <name> --value <text>
  control-atomcrafter browser press --key <key>`;

if (command === 'launch') await launch();
else if (command === 'doctor') await doctor();
else if (command === 'cleanup') await cleanup();
else if (command === 'browser' && sub === 'snapshot') await snapshot(rest);
else if (command === 'browser' && sub === 'screenshot') await screenshot(rest);
else if (command === 'browser' && sub === 'click') await click(rest);
else if (command === 'browser' && sub === 'fill') await fill(rest);
else if (command === 'browser' && sub === 'press') await press(rest);
else die(usage);
