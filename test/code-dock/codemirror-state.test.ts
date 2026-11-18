// @vitest-environment node
// One @codemirror/state copy. Extensions from other packages are Facets/Fields
// whose instanceof checks fail if a second copy of the module is loaded.

import { EditorState } from '@codemirror/state';
import { javascript } from '@codemirror/lang-javascript';
import { history } from '@codemirror/commands';
import { describe, expect, test } from 'vitest';

describe('codemirror-state — one copy of the module', () => {
  test('an editor can be created from the packages the UI actually mixes', () => {
    expect(
      () =>
        EditorState.create({
          doc: 'const x = 1',
          extensions: [javascript(), history()],
        }),
      'javascript() and history() must be recognised as extensions of this EditorState'
    ).not.toThrow();
  });
});
