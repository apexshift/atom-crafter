// consumer: IDE Monaco HTML structural diagnostics (#606)
// Validates open/close tag structure for `.html` and `.astro` template content.
// Uses htmlparser2 for tokenization (handles comments, script/style, entities).

import type * as Monaco from 'monaco-editor';
import { Parser } from 'htmlparser2';

const OWNER = 'html-structural';
const DEBOUNCE_MS = 300;

const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

interface StackEntry {
  name: string;
  /** Character offset of the opening tag in the source string. */
  offset: number;
}

export interface HtmlStructuralError {
  message: string;
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

/** Build a map of line-start character offsets for fast offset→line/col lookup. */
function buildLineStartMap(source: string): number[] {
  const map = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') map.push(i + 1);
  }
  return map;
}

/** Binary-search line-start map to convert a character offset to 1-based line/col. */
function offsetToPos(map: number[], offset: number): { line: number; column: number } {
  let lo = 0;
  let hi = map.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (map[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - map[lo] + 1 };
}

/**
 * Extract the HTML template portion from an Astro source file.
 * Returns the template string and the line offset to apply when reporting errors.
 * Returns null if the source has no valid frontmatter fences.
 */
export function extractHtmlTemplate(source: string): { html: string; lineOffset: number } | null {
  const lines = source.split('\n');
  if (lines[0]?.trim() !== '---') return null;
  const closeIdx = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (closeIdx < 0) return null;
  return {
    html: lines.slice(closeIdx + 1).join('\n'),
    lineOffset: closeIdx + 1,
  };
}

/**
 * Parse a string of HTML and return structural errors (unclosed/mismatched tags).
 * `lineOffset` is added to all reported line numbers (for Astro template extraction).
 *
 * Detection strategy:
 * - Maintains an explicit open-tag stack; void elements are skipped.
 * - isImplied=true closes that share the same startIndex as their open are
 *   self-closing tags (`<Tag />`); all other implied closes are parser-repair
 *   events that are skipped so the stack retains the mismatch signal.
 * - Remaining stack entries after parsing = unclosed tags.
 */
export function parseHtmlErrors(source: string, lineOffset = 0): HtmlStructuralError[] {
  const errors: HtmlStructuralError[] = [];
  const lineMap = buildLineStartMap(source);
  const stack: StackEntry[] = [];

  let parser: Parser;

  parser = new Parser(
    {
      onopentag(name) {
        if (VOID_ELEMENTS.has(name)) return;
        stack.push({ name, offset: parser.startIndex });
      },

      onclosetag(name, isImplied) {
        if (VOID_ELEMENTS.has(name)) return;

        if (isImplied) {
          // A close whose startIndex equals the open's offset is a self-closing
          // tag (`<Tag />`). Pop it from the stack.
          // Any other implied close is the parser repairing a mismatch; skip
          // it so the stack still shows the mismatched open tag.
          const top = stack[stack.length - 1];
          if (top?.name === name && top.offset === parser.startIndex) {
            stack.pop();
          }
          return;
        }

        // Explicit closing tag from the source.
        const top = stack[stack.length - 1];
        if (!top) {
          const { line, column } = offsetToPos(lineMap, parser.startIndex);
          errors.push({
            message: `Unexpected closing tag </${name}>`,
            startLineNumber: line + lineOffset,
            startColumn: column,
            endLineNumber: line + lineOffset,
            endColumn: column + name.length + 3,
          });
          return;
        }
        if (top.name !== name) {
          const { line, column } = offsetToPos(lineMap, parser.startIndex);
          errors.push({
            message: `Mismatched tag: expected </${top.name}>, found </${name}>`,
            startLineNumber: line + lineOffset,
            startColumn: column,
            endLineNumber: line + lineOffset,
            endColumn: column + name.length + 3,
          });
          return;
        }
        stack.pop();
      },
    },
    { recognizeSelfClosing: true },
  );

  parser.write(source);
  parser.end();

  // Any tags remaining on the stack were never explicitly closed.
  for (const entry of stack) {
    const { line, column } = offsetToPos(lineMap, entry.offset);
    errors.push({
      message: `Unclosed tag <${entry.name}>`,
      startLineNumber: line + lineOffset,
      startColumn: column,
      endLineNumber: line + lineOffset,
      endColumn: column + entry.name.length + 2,
    });
  }

  return errors;
}

/**
 * Attach HTML structural diagnostics to a Monaco model.
 * Runs an initial analysis immediately, then debounces on content changes.
 * Dispose the returned handle to remove markers and cancel pending runs.
 */
export function attachHtmlMarkers(
  monaco: typeof Monaco,
  model: Monaco.editor.ITextModel,
): Monaco.IDisposable {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function run(): void {
    const source = model.getValue();
    const language = model.getLanguageId();

    const extracted = language === 'astro' ? extractHtmlTemplate(source) : null;
    const { html, lineOffset } = extracted ?? { html: source, lineOffset: 0 };

    const structural = parseHtmlErrors(html, lineOffset);
    monaco.editor.setModelMarkers(
      model,
      OWNER,
      structural.map((e) => ({
        severity: monaco.MarkerSeverity.Error,
        message: e.message,
        startLineNumber: e.startLineNumber,
        startColumn: e.startColumn,
        endLineNumber: e.endLineNumber,
        endColumn: e.endColumn,
      })),
    );
  }

  function scheduleRun(): void {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(run, DEBOUNCE_MS);
  }

  run();

  const sub = model.onDidChangeContent(scheduleRun);

  return {
    dispose() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      sub.dispose();
      monaco.editor.setModelMarkers(model, OWNER, []);
    },
  };
}
