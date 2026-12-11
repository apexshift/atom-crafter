#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const SCANNED = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.cts', '.mts']);
const FIX = 'Put the reason in an ADR and point at it with // see docs/adr/NNNN, or delete the comment.';

function licenseBody(body) {
  return /SPDX-License-Identifier|\bCopyright\b|\bLicense\b|\bLicence\b/.test(body);
}

function licenseHeaderPositions(text, spans) {
  const allowed = new Set();
  let cursor = 0;
  if (text.startsWith('#!')) {
    const nl = text.indexOf('\n');
    cursor = nl === -1 ? text.length : nl + 1;
  }
  const ordered = [...spans].sort((a, b) => a.pos - b.pos);
  for (const span of ordered) {
    if (text.slice(cursor, span.pos).trim() !== '') break;
    if (!licenseBody(span.body)) break;
    allowed.add(span.pos);
    cursor = span.charEnd;
  }
  return allowed;
}

const ALLOWS = [
  {
    name: 'license',
    ok(_filePath, _body, _text, pos, licensed) {
      return licensed.has(pos);
    },
  },
  {
    name: 'eslint-disable',
    ok(_filePath, body) {
      return /^eslint-disable-next-line\s+\S[\s\S]*\s--\s+\S/.test(body);
    },
  },
  {
    name: 'ts-expect-error',
    ok(filePath, body) {
      return isTestPath(filePath) && /^@ts-expect-error\s+\S/.test(body);
    },
  },
  {
    name: 'adr',
    ok(_filePath, body) {
      return /^see docs\/adr\/\d{4}\b\S*$/.test(body);
    },
  },
  {
    name: 'binding-marker',
    ok(_filePath, body) {
      return /^(global-shortcut|widget-local|key-relay):\s*\S/.test(body);
    },
  },
  {
    name: 'vitest-environment',
    ok(_filePath, body) {
      return /^@vitest-environment\s+(node|jsdom)$/.test(body);
    },
  },
];

function isTestPath(filePath) {
  return filePath.startsWith('test/') || filePath.includes('/test/');
}

function isScanned(filePath) {
  return SCANNED.has(path.extname(filePath));
}

function scriptKind(ext) {
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function lineStartsOf(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts, pos) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (starts[mid] > pos) hi = mid - 1;
    else lo = mid;
  }
  return lo;
}

function commentBody(raw) {
  let body = raw;
  if (body.startsWith('//')) body = body.slice(2);
  else if (body.startsWith('/*')) {
    body = body.slice(2);
    if (body.endsWith('*/')) body = body.slice(0, -2);
  }
  const stripped = body
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\*/, ''))
    .join('\n');
  return stripped.trim();
}

function commentSpans(filePath, text) {
  const source = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(path.extname(filePath)),
  );
  const starts = lineStartsOf(text);
  const seen = new Set();
  const spans = [];

  function take(ranges) {
    if (!ranges) return;
    for (const range of ranges) {
      const key = `${range.pos}:${range.end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      spans.push({
        start: lineAt(starts, range.pos) + 1,
        end: lineAt(starts, Math.max(range.pos, range.end - 1)) + 1,
        body: commentBody(text.slice(range.pos, range.end)),
        pos: range.pos,
        charEnd: range.end,
      });
    }
  }

  function visit(node) {
    take(ts.getLeadingCommentRanges(text, node.pos));
    take(ts.getTrailingCommentRanges(text, node.end));
    if (ts.isJsxExpression(node)) take(ts.getTrailingCommentRanges(text, node.getStart(source) + 1));
    ts.forEachChild(node, visit);
  }

  visit(source);
  take(ts.getTrailingCommentRanges(text, source.end));
  return spans;
}

function isAllowed(filePath, span, text, licensed) {
  return ALLOWS.some((rule) => rule.ok(filePath, span.body, text, span.pos, licensed));
}

function movedLineBag(removedLines) {
  const bag = new Map();
  for (const line of removedLines) {
    bag.set(line.text, (bag.get(line.text) ?? 0) + 1);
  }
  return function takeMoved(text) {
    const count = bag.get(text) ?? 0;
    if (count < 1) return false;
    if (count === 1) bag.delete(text);
    else bag.set(text, count - 1);
    return true;
  };
}

export function commentViolations(addedLines, readFile, removedLines = []) {
  const takeMoved = movedLineBag(removedLines);
  const texts = new Map();
  const spansByPath = new Map();

  function textOf(filePath) {
    if (!texts.has(filePath)) texts.set(filePath, readFile(filePath));
    return texts.get(filePath);
  }

  function badSpans(filePath) {
    if (!spansByPath.has(filePath)) {
      const text = textOf(filePath);
      const spans = commentSpans(filePath, text);
      const licensed = licenseHeaderPositions(text, spans);
      spansByPath.set(
        filePath,
        spans.filter((span) => !isAllowed(filePath, span, text, licensed)),
      );
    }
    return spansByPath.get(filePath);
  }

  const violations = [];
  for (const line of addedLines) {
    if (!isScanned(line.path)) continue;
    const hit = badSpans(line.path).some((span) => line.line >= span.start && line.line <= span.end);
    if (hit && !takeMoved(line.text)) violations.push({ path: line.path, line: line.line, text: line.text });
  }
  return violations;
}

function repoPath(filePath) {
  return filePath.split('\\').join('/');
}

function stripDiffPrefix(filePath) {
  if (/^[a-z]\//.test(filePath)) return filePath.slice(2);
  return filePath;
}

function readGitPath(input, start) {
  let i = start;
  while (i < input.length && (input[i] === ' ' || input[i] === '\t')) i += 1;
  if (input[i] !== '"') {
    const begin = i;
    while (i < input.length && input[i] !== ' ' && input[i] !== '\t') i += 1;
    return { path: input.slice(begin, i), next: i };
  }
  i += 1;
  let filePath = '';
  while (i < input.length && input[i] !== '"') {
    if (input[i] === '\\' && i + 1 < input.length) {
      const next = input[i + 1];
      if (next === 'n') filePath += '\n';
      else if (next === 't') filePath += '\t';
      else if (next === '\\' || next === '"') filePath += next;
      else if (next >= '0' && next <= '7') {
        filePath += String.fromCharCode(Number.parseInt(input.slice(i + 1, i + 4), 8));
        i += 4;
        continue;
      } else filePath += next;
      i += 2;
      continue;
    }
    filePath += input[i];
    i += 1;
  }
  if (input[i] === '"') i += 1;
  return { path: filePath, next: i };
}

function pathFromDiffHeader(line) {
  const rest = line.slice('diff --git '.length);
  const first = readGitPath(rest, 0);
  const second = readGitPath(rest, first.next);
  return repoPath(stripDiffPrefix(second.path));
}

function pathAfterMarker(line, marker) {
  const { path: filePath } = readGitPath(line, marker.length);
  if (!filePath || filePath === '/dev/null') return null;
  return repoPath(stripDiffPrefix(filePath));
}

function linesFromDiff(diffText) {
  const added = [];
  const removed = [];
  let filePath = null;
  let skip = false;
  let inHunk = false;
  let newLine = 0;

  for (const raw of diffText.split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line.startsWith('diff --git ')) {
      filePath = pathFromDiffHeader(line);
      skip = false;
      inHunk = false;
      continue;
    }
    if (!inHunk && line.startsWith('rename to ')) {
      const next = pathAfterMarker(line, 'rename to ');
      if (next) filePath = next;
      continue;
    }
    if (!inHunk && (line.startsWith('Binary files ') || line.startsWith('GIT binary patch'))) {
      skip = true;
      inHunk = false;
      continue;
    }
    if (!inHunk && line.startsWith('+++ ')) {
      const next = pathAfterMarker(line, '+++ ');
      if (next) filePath = next;
      else skip = true;
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      newLine = Number(hunk[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk || skip || !filePath || !isScanned(filePath)) continue;
    if (line.startsWith('+')) {
      added.push({ path: filePath, line: newLine, text: line.slice(1) });
      newLine += 1;
      continue;
    }
    if (line.startsWith('-')) {
      removed.push({ path: filePath, text: line.slice(1) });
      continue;
    }
    if (line.startsWith('\\')) continue;
    if (line.startsWith(' ')) newLine += 1;
  }
  return { added, removed };
}

function addedLinesFromText(filePath, text) {
  if (text.length === 0) return [];
  const rows = text.split('\n');
  if (rows[rows.length - 1] === '') rows.pop();
  return rows.map((row, index) => ({
    path: filePath,
    line: index + 1,
    text: row.endsWith('\r') ? row.slice(0, -1) : row,
  }));
}

function gitOrExit(args) {
  const result = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    const detail = `${result.stderr || ''}${result.stdout || ''}`.trim();
    console.error(detail || `git ${args[0]} failed`);
    process.exit(1);
  }
  return result.stdout;
}

function resolveBase(argv) {
  const index = argv.indexOf('--base');
  if (index !== -1) {
    const rev = argv[index + 1];
    if (!rev || rev.startsWith('--')) {
      console.error('Cannot resolve merge base with origin/main.');
      process.exit(1);
    }
    return rev;
  }
  if (process.env.NO_NEW_COMMENTS_BASE) return process.env.NO_NEW_COMMENTS_BASE;
  const result = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
  });
  const sha = (result.stdout || '').trim();
  if (result.status !== 0 || !sha) {
    console.error('Cannot resolve merge base with origin/main.');
    process.exit(1);
  }
  return sha;
}

function collectLines(base) {
  const diff = linesFromDiff(gitOrExit(['diff', '-U0', '-M', '--src-prefix=a/', '--dst-prefix=b/', base]));
  const untracked = gitOrExit(['ls-files', '--others', '--exclude-standard', '-z']);
  for (const filePath of untracked.split('\0')) {
    if (!filePath || !isScanned(filePath)) continue;
    const buf = readFileSync(filePath);
    if (buf.includes(0)) continue;
    diff.added.push(...addedLinesFromText(repoPath(filePath), buf.toString('utf8')));
  }
  return diff;
}

function main() {
  const { added, removed } = collectLines(resolveBase(process.argv.slice(2)));
  const violations = commentViolations(added, (filePath) => readFileSync(filePath, 'utf8'), removed);
  if (violations.length > 0) {
    for (const violation of violations) {
      console.log(`${violation.path}:${violation.line}: ${violation.text}`);
    }
    console.log(FIX);
    process.exit(1);
  }
  console.log(`${violations.length} new comments`);
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(path.resolve(entry)).href) main();
