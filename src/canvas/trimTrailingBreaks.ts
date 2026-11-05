// Drop trailing <br> nodes from inline content committed from the canvas.
// consumer: canvas inline text editing — called by App.tsx onTextEditCommit
//
// Shift+Enter at the end of a contenteditable makes the browser add a
// placeholder <br> so the caret has an empty line to sit on — the DOM ends
// "Line one<br><br>". Trailing breaks render nothing inside a block, so none
// of them are content worth writing to source. Breaks between lines stay.

type InlineNode = { kind: string; name?: string };

const isBreak = (n: InlineNode): boolean => n.kind === 'element' && n.name === 'br';

export function trimTrailingBreaks<T extends InlineNode>(nodes: readonly T[]): T[] {
  let end = nodes.length;
  while (end > 0 && isBreak(nodes[end - 1]!)) end--;
  return nodes.slice(0, end);
}
