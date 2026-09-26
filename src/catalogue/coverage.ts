// Entry-or-marker rule for the shared widget directory (#336). Every component
// file there needs a sibling `<Name>.examples.tsx` or a one-line marker naming
// why it has none, in the declaration-marker pattern of ADR 0005:
//
//   // consumer: specific bit of chrome, shown only in the title bar.
//
// A census, not an analysis: it reads file names and one comment line.

export type CoverageFile = { name: string; source: string };

const EXAMPLES = /\.examples\.tsx$/;
const MARKER = /^\s*\/\/\s*consumer:(.*)$/m;

/** Returns the sibling examples filename for a given source file name/path. */
function siblingExamples(name: string): string {
  return name.replace(/\.tsx?$/, '.examples.tsx');
}

/** A component file is a `.ts` or `.tsx` (not a `.d.ts`) that is not an examples file. */
export function isComponentFile(name: string): boolean {
  return /\.tsx?$/.test(name) && !/\.d\.ts$/.test(name) && !EXAMPLES.test(name);
}

/** Component files with neither a sibling examples file nor a marker; a marker with no reason counts as missing. */
export function filesMissingCoverage(files: CoverageFile[]): string[] {
  const present = new Set(files.map((f) => f.name));
  return files
    .filter((f) => isComponentFile(f.name))
    .filter((f) => !present.has(siblingExamples(f.name)))
    .filter((f) => !(MARKER.exec(f.source)?.[1].trim()))
    .map((f) => f.name)
    .sort();
}
