// The shared focus-context predicate (#148) — the one answer to "is the user
// typing". The non-Element cases are here as contract, not incidentally: a key
// relayed out of the canvas arrives with `document` as its target.

import { beforeEach, describe, expect, test } from 'vitest';
import { isInCodeEditor, isInStructure, isInTextField, isOnActivatable } from '../../electron-renderer/app/shortcuts/focus-context';

/**
 * Parse a fragment and hand back the element carrying `data-t`.
 *
 * Typed `Element`, not `HTMLElement`: one fixture targets an `<svg>` inside a
 * button, which is the case the predicates are element-typed for.
 */
function mount(html: string): Element {
  document.body.innerHTML = html;
  const target = document.querySelector('[data-t]');
  if (!target) throw new Error('fixture has no [data-t] element');
  return target;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('isInTextField', () => {
  test('an input is a text field', () => {
    expect(isInTextField(mount('<input data-t />'))).toBe(true);
  });

  test('a textarea is a text field', () => {
    expect(isInTextField(mount('<textarea data-t></textarea>'))).toBe(true);
  });

  test('a select is a text field', () => {
    // The four widget-local sites include SELECT and App.jsx:1832 does not.
    // ADR-0006 follows the four: arrow keys on an open select belong to it.
    expect(isInTextField(mount('<select data-t><option>a</option></select>'))).toBe(true);
  });

  test('a contenteditable element is a text field', () => {
    expect(isInTextField(mount('<div contenteditable="true" data-t></div>'))).toBe(true);
  });

  test('a descendant of a contenteditable region is a text field', () => {
    // The caret sits in the region, not on the element the event names, so
    // asking only about the element itself is the wrong question.
    expect(isInTextField(mount('<div contenteditable="true"><span data-t>x</span></div>'))).toBe(true);
  });

  test('a contenteditable="false" element inside an editable region is not', () => {
    // The inner attribute wins: an embedded widget in a rich-text field is not
    // somewhere the user can type.
    expect(isInTextField(mount('<div contenteditable="true"><span contenteditable="false" data-t>x</span></div>'))).toBe(false);
  });

  test('a descendant of a contenteditable="false" island is not', () => {
    expect(isInTextField(
      mount('<div contenteditable="true"><span contenteditable="false"><b data-t>x</b></span></div>'),
    )).toBe(false);
  });

  test('a plain element is not a text field', () => {
    expect(isInTextField(mount('<div data-t>x</div>'))).toBe(false);
  });

  test('a button is not a text field', () => {
    expect(isInTextField(mount('<button data-t>Go</button>'))).toBe(false);
  });

  test('document answers false rather than throwing', () => {
    // What a key relayed out of the canvas arrives with.
    expect(isInTextField(document)).toBe(false);
  });

  test('null answers false rather than throwing', () => {
    expect(isInTextField(null)).toBe(false);
  });

  test('window answers false rather than throwing', () => {
    expect(isInTextField(window)).toBe(false);
  });
});

describe('isInCodeEditor', () => {
  test('the code editor container itself is the code editor', () => {
    expect(isInCodeEditor(mount('<div class="code-editor" data-t></div>'))).toBe(true);
  });

  test('a descendant of the code editor is in the code editor', () => {
    expect(isInCodeEditor(
      mount('<div class="code-editor"><div class="cm-content"><span data-t>x</span></div></div>'),
    )).toBe(true);
  });

  test('an element outside the code editor is not', () => {
    expect(isInCodeEditor(mount('<div class="panel"><span data-t>x</span></div>'))).toBe(false);
  });

  test('a text field outside the code editor is not', () => {
    expect(isInCodeEditor(mount('<input data-t />'))).toBe(false);
  });

  test('document answers false rather than throwing', () => {
    expect(isInCodeEditor(document)).toBe(false);
  });

  test('null answers false rather than throwing', () => {
    expect(isInCodeEditor(null)).toBe(false);
  });
});

describe('isOnActivatable', () => {
  test('a button is activatable', () => {
    expect(isOnActivatable(mount('<button data-t>Go</button>'))).toBe(true);
  });

  test('a link is activatable', () => {
    expect(isOnActivatable(mount('<a href="#" data-t>Go</a>'))).toBe(true);
  });

  test('role="button" is activatable', () => {
    expect(isOnActivatable(mount('<div role="button" data-t>Go</div>'))).toBe(true);
  });

  test('a descendant of a button is activatable', () => {
    // Enter on a button's icon means "press this button", the same as Enter on
    // the button — which is why the spelling is closest(), not tagName.
    expect(isOnActivatable(mount('<button><svg data-t></svg></button>'))).toBe(true);
  });

  test('a plain element is not activatable', () => {
    expect(isOnActivatable(mount('<div data-t>x</div>'))).toBe(false);
  });

  test('an input is not activatable', () => {
    expect(isOnActivatable(mount('<input data-t />'))).toBe(false);
  });

  test('document answers false rather than throwing', () => {
    expect(isOnActivatable(document)).toBe(false);
  });

  test('null answers false rather than throwing', () => {
    expect(isOnActivatable(null)).toBe(false);
  });
});

describe('isInStructure', () => {
  test('a treeitem inside the Page structure tree is in Structure', () => {
    expect(isInStructure(mount(
      '<div role="tree" aria-label="Page structure"><div role="treeitem" data-t>h1</div></div>',
    ))).toBe(true);
  });

  test('a tree with a different name is not Structure', () => {
    expect(isInStructure(mount(
      '<div role="tree" aria-label="Pages"><div role="treeitem" data-t>index</div></div>',
    ))).toBe(false);
  });

  test('document answers false rather than throwing', () => {
    expect(isInStructure(document)).toBe(false);
  });
});
