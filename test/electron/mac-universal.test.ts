// @vitest-environment node
// A mac universal build packages x64 and arm64 separately and then merges the
// two .app bundles. @electron/universal refuses to merge a Mach-O file that is
// byte-identical in both inputs unless x64ArchFiles declares it arch-specific
// (it cannot tell "already fat" from "wrong binary in both"). node-pty ships
// every prebuild in one platform-independent tarball, so its darwin binaries
// are identical in both inputs by construction — nothing to lipo, everything
// to declare.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { covers } from '../buildPatterns';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NODE_PTY = path.join('node_modules', 'node-pty');
// asarUnpack'd files land here inside the packed .app, and these bundle-relative
// paths are what @electron/universal matches x64ArchFiles against.
const UNPACKED = path.join('Contents', 'Resources', 'app.asar.unpacked');

// Mach-O magic bytes — covers all four variants (32/64-bit × LE/BE) plus fat
// universals. Reading 4 bytes is orders of magnitude faster than shelling out
// to `file` on every binary, which times out on cold CI runners.
const MACHO_MAGICS = [
  [0xcf, 0xfa, 0xed, 0xfe], // 64-bit LE (MH_MAGIC_64)
  [0xce, 0xfa, 0xed, 0xfe], // 32-bit LE (MH_MAGIC)
  [0xca, 0xfe, 0xba, 0xbe], // fat/universal (FAT_MAGIC, big-endian)
  [0xfe, 0xed, 0xfa, 0xcf], // 64-bit BE
  [0xfe, 0xed, 0xfa, 0xce], // 32-bit BE
];
const isMachO = (abs: string): boolean => {
  const buf = Buffer.alloc(4);
  try {
    const fd = fs.openSync(abs, 'r');
    let n = 0;
    try {
      n = fs.readSync(fd, buf, 0, 4, 0);
    } finally {
      fs.closeSync(fd);
    }
    if (n < 4) return false;
  } catch {
    return false;
  }
  return MACHO_MAGICS.some((m) => m.every((byte, i) => buf[i] === byte));
};

const machOFilesIn = (rel: string): string[] => {
  const found: string[] = [];
  const walk = (r: string) => {
    for (const entry of fs.readdirSync(path.join(ROOT, r), { withFileTypes: true })) {
      const next = path.join(r, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) walk(next);
      else if (entry.isFile() && isMachO(path.join(ROOT, next))) found.push(next);
    }
  };
  walk(rel);
  return found;
};

describe('mac universal — node-pty prebuilds are declared arch-specific', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const x64ArchFiles: string | undefined = pkg.build?.mac?.x64ArchFiles;

  test('every Mach-O file node-pty ships is covered by x64ArchFiles', () => {
    const machO = machOFilesIn(NODE_PTY);
    expect(machO.length > 0, ['node-pty ships Mach-O binaries to declare', 'none found — has it stopped shipping darwin prebuilds?'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const rel of machO) {
      const packed = path.join(UNPACKED, rel);
      expect(x64ArchFiles != null && covers(x64ArchFiles, packed), [`${packed} is declared arch-specific, so the universal merge skips it`, `build.mac.x64ArchFiles does not cover it — ${x64ArchFiles}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      expect(x64ArchFiles != null && covers(x64ArchFiles, packed.split('/').join('\\')), [`${packed} still matches when the path uses backslashes`, `build.mac.x64ArchFiles does not cover it — ${x64ArchFiles}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });

  test('both darwin prebuilds ship, because node-pty picks one by process.arch', () => {
    // Declaring the prebuilds arch-specific means the merge keeps the x64
    // input's copy of both directories rather than lipo-ing them. That is only
    // harmless because the loader resolves a directory per arch at runtime.
    expect(/prebuilds\/" \+ process\.platform \+ "-" \+ process\.arch|prebuilds\/\$\{process\.platform\}-\$\{process\.arch\}/.test(fs.readFileSync(path.join(ROOT, NODE_PTY, 'lib', 'utils.js'), 'utf8')), ['node-pty resolves its native module under prebuilds/<platform>-<arch>', 'the loader no longer keys on process.arch, so one merged copy may be the wrong binary'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    for (const arch of ['darwin-x64', 'darwin-arm64']) {
      const dir = path.join(NODE_PTY, 'prebuilds', arch);
      expect(fs.existsSync(path.join(ROOT, dir)), [`${dir} is installed, so the universal app can serve that arch`, 'it is missing from node_modules'].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
      const patterns: string[] = pkg.build?.asarUnpack || [];
      const file = path.join(dir, 'pty.node');
      expect(patterns.some((p) => covers(p, file)), [`${file} is unpacked, so the loader can require it from disk`, `no asarUnpack pattern covers it — ${patterns.join(' , ')}`].filter((x) => x != null && x !== '').join('\n    ')).toBe(true);
    }
  });
});
