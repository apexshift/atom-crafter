#!/usr/bin/env node
import { execSync, spawn } from 'node:child_process';
const url = 'http://localhost:5173/props-gate.html';
try {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  execSync(`open ${url}`, { stdio: 'inherit' });
  console.log(`Opened existing Vite at ${url}`);
} catch {
  const child = spawn('vite', ['--open', '/props-gate.html'], { stdio: 'inherit', shell: true });
  child.on('exit', (code) => process.exit(code ?? 0));
}
