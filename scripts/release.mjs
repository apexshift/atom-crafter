#!/usr/bin/env node
// Usage: node scripts/release.mjs [patch|minor|major|x.y.z]
//
// Bumps the version in package.json, commits, tags, and pushes — one step
// that keeps every release consistent. The tag push is what triggers CI.
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PKG_PATH = path.join(ROOT, 'package.json');
const CHANGELOG_PATH = path.join(ROOT, 'CHANGELOG.md');

// ── helpers ──────────────────────────────────────────────────────────────────

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

function die(message) {
  console.error(`\nrelease: ${message}\n`);
  process.exit(1);
}

function bumpVersion(current, bump) {
  const [major, minor, patch] = current.split('.').map(Number);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (/^\d+\.\d+\.\d+$/.test(bump)) return bump;
  die(`bump must be patch, minor, major, or an explicit x.y.z — got "${bump}"`);
}

// ── guards ───────────────────────────────────────────────────────────────────

const bump = process.argv[2];
if (!bump) die('missing argument — usage: node scripts/release.mjs [patch|minor|major|x.y.z]');

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch !== 'main') die(`must be on main (currently on "${branch}")`);

const status = git('status', '--porcelain');
if (status) die('working tree is not clean — commit or stash changes first');

try {
  git('fetch', '--quiet', 'origin', 'main');
} catch {
  die('could not fetch from origin — check your network or remote config');
}

const behind = git('rev-list', '--count', 'HEAD..origin/main');
if (behind !== '0') die(`local main is ${behind} commit(s) behind origin — pull first`);

// ── bump ─────────────────────────────────────────────────────────────────────

const pkg = JSON.parse(readFileSync(PKG_PATH, 'utf8'));
const oldVersion = pkg.version;
const newVersion = bumpVersion(oldVersion, bump);

if (newVersion === oldVersion) die(`version is already ${oldVersion}`);

const existing = (() => { try { return git('rev-parse', `v${newVersion}`); } catch { return null; } })();
if (existing) die(`tag v${newVersion} already exists`);

pkg.version = newVersion;
writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n');

const today = new Date().toISOString().slice(0, 10);
const changelog = readFileSync(CHANGELOG_PATH, 'utf8');
if (!changelog.includes('## [Unreleased]')) die('CHANGELOG.md has no [Unreleased] section — add one before releasing');

// Extract the content between [Unreleased] and the next ## heading (or EOF).
const unreleasedContent = changelog.split('## [Unreleased]')[1] ?? '';
const nextHeading = unreleasedContent.indexOf('\n## ');
const body = (nextHeading === -1 ? unreleasedContent : unreleasedContent.slice(0, nextHeading)).trim();
if (!body) die('CHANGELOG.md [Unreleased] section is empty — document what changed before releasing');

// Soft reminder — roadmap status is not auto-edited here (see docs/release-housekeeping.md).
console.log('  reminder: if Unreleased closed a roadmap row, docs/roadmap.md should already be updated');

const updatedChangelog = changelog.replace(
  '## [Unreleased]',
  `## [Unreleased]\n\n## [${newVersion}] - ${today}`,
);
writeFileSync(CHANGELOG_PATH, updatedChangelog);

console.log(`  ${oldVersion} → ${newVersion}`);

// ── commit + tag + push ───────────────────────────────────────────────────────

git('add', 'package.json', 'CHANGELOG.md');
git('commit', '--message', `chore: release v${newVersion}`);
git('tag', `v${newVersion}`);

console.log(`  tagged v${newVersion}`);

try {
  execFileSync('git', ['push', 'origin', 'main', `v${newVersion}`], {
    cwd: ROOT,
    stdio: 'inherit',
  });
} catch {
  // Push failed — roll back the local commit and tag so the repo stays clean.
  git('tag', '--delete', `v${newVersion}`);
  git('reset', '--soft', 'HEAD~1');
  die('push failed — local commit and tag have been rolled back');
}

console.log(`\n  Released v${newVersion} — CI is building now.\n`);
