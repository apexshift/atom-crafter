// Match a path against an electron-builder build pattern (files, asarUnpack,
// mac.x64ArchFiles). electron-builder and @electron/universal hand these to
// minimatch, so tests that assert a pattern covers a file have to agree with
// minimatch or the guard is worthless in both directions. One copy, so two
// tests can't judge the same pattern differently.

// ** spans path separators, and a leading **/ also matches nothing at all —
// **/node_modules/x covers node_modules/x. * stops at one separator.
export const covers = (pattern: string, rel: string) => {
  // asarUnpack and x64ArchFiles are forward-slash patterns. A Windows
  // path.join result is the same file and must still match.
  const file = rel.split('\\').join('/');
  if (pattern === file) return true;
  const literal = (part: string) =>
    part.split('*').map((p) => p.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('[^/]*');
  const source = pattern
    .split('**/')
    .map((part) => part.split('**').map(literal).join('.*'))
    .join('(?:.*/)?');
  return new RegExp('^' + source + '$').test(file);
};
