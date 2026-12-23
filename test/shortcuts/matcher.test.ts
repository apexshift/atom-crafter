// The matcher seam (#150) — the single place that resolves a keypress to a
// command id. Tests cover all acceptance criteria: key matching, modifier
// exactness, scope terms, modal detection, document target, eventless/resolver
// agreement, devOnly in production, and the dock toggle proof surface
// (including the absorbed fullscreen-toggle predicate).

import { beforeEach, describe, expect, test, vi } from 'vitest';
import { commandIsActive, matchEvent, type AppMode } from '../../electron-renderer/app/shortcuts/matcher';

// ---------------------------------------------------------------------------
// Helpers.
// ---------------------------------------------------------------------------

const noMode: AppMode = {
  preview: false,
  cms: false,
  codeDock: false,
  codeFullscreen: false,
  drilledIn: false,
};

function mode(overrides: Partial<AppMode>): AppMode {
  return { ...noMode, ...overrides };
}

/**
 * Construct a KeyboardEvent. The `target` option is applied via
 * `Object.defineProperty` (target is read-only on un-dispatched events).
 */
function key(opts: {
  key: string;
  code?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: opts.key,
    code: opts.code ?? '',
    metaKey: opts.metaKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    altKey: opts.altKey ?? false,
    shiftKey: opts.shiftKey ?? false,
    bubbles: true,
    cancelable: true,
  });
  if (opts.target !== undefined) {
    Object.defineProperty(e, 'target', { value: opts.target });
  }
  return e;
}

function mount(html: string): Element {
  document.body.innerHTML = html;
  const el = document.querySelector('[data-t]');
  if (!el) throw new Error('fixture has no [data-t]');
  return el;
}

beforeEach(() => { document.body.innerHTML = ''; });

// ---------------------------------------------------------------------------
// Key matching — named keys.
// ---------------------------------------------------------------------------

describe('named key matching', () => {
  test('Enter resolves toggleCodeFullscreen when code dock is open', () => {
    // CmdOrCtrl+Shift+Enter with scope: ['code-dock']
    expect(
      matchEvent(key({ key: 'Enter', metaKey: true, shiftKey: true }), mode({ codeDock: true }))
    ).toBe('toggleCodeFullscreen');
  });

  test('Escape resolves exitCodeFullscreen when fullscreen, no modal, no preview', () => {
    expect(
      matchEvent(key({ key: 'Escape' }), mode({ codeFullscreen: true }))
    ).toBe('exitCodeFullscreen');
  });

  test('Delete resolves deleteElement when not in a text field', () => {
    expect(
      matchEvent(key({ key: 'Delete', target: mount('<div data-t></div>') }), noMode)
    ).toBe('deleteElement');
  });

  test('Backspace also resolves deleteElement', () => {
    expect(
      matchEvent(key({ key: 'Backspace', target: mount('<div data-t></div>') }), noMode)
    ).toBe('deleteElement');
  });
});

// ---------------------------------------------------------------------------
// Key matching — letters (case-insensitive).
// ---------------------------------------------------------------------------

describe('letter matching — case-insensitive', () => {
  test('lowercase s resolves showStylePanel outside text fields', () => {
    expect(
      matchEvent(key({ key: 's', target: mount('<div data-t></div>') }), noMode)
    ).toBe('showStylePanel');
  });

  test('uppercase S also resolves showStylePanel (case-insensitive comparison)', () => {
    // S with no Shift in the accelerator — the comparison is case-insensitive,
    // so S and s both match the accelerator 'S'.
    expect(
      matchEvent(key({ key: 'S', target: mount('<div data-t></div>') }), noMode)
    ).toBe('showStylePanel');
  });

  test('J without modifier resolves toggleAssetsPanel outside text fields', () => {
    expect(
      matchEvent(key({ key: 'j', target: mount('<div data-t></div>') }), noMode)
    ).toBe('toggleAssetsPanel');
  });
});

// ---------------------------------------------------------------------------
// Key matching — digits.
// ---------------------------------------------------------------------------

describe('digit matching', () => {
  test('1 resolves showDesktopBreakpoint outside text fields', () => {
    expect(
      matchEvent(key({ key: '1', target: mount('<div data-t></div>') }), noMode)
    ).toBe('showDesktopBreakpoint');
  });
});

// ---------------------------------------------------------------------------
// Key matching — Alt on physical key (ADR-0004 ⌥C case).
// ---------------------------------------------------------------------------

describe('Alt accelerator matches e.code, not e.key', () => {
  test('Alt+C resolves toggleCmsPanel when e.code is KeyC and e.key is ç', () => {
    // On macOS, ⌥C produces the character ç; the accelerator must compare e.code.
    expect(
      matchEvent(
        key({ key: 'ç', code: 'KeyC', altKey: true, target: mount('<div data-t></div>') }),
        noMode,
      )
    ).toBe('toggleCmsPanel');
  });

  test('e.key === C (no rewrite) also resolves when code is KeyC', () => {
    // On a layout where ⌥C does not rewrite the key, code comparison still wins.
    expect(
      matchEvent(
        key({ key: 'C', code: 'KeyC', altKey: true, target: mount('<div data-t></div>') }),
        noMode,
      )
    ).toBe('toggleCmsPanel');
  });

  test('wrong code (different physical key) does not resolve', () => {
    expect(
      matchEvent(
        key({ key: 'ç', code: 'KeyX', altKey: true, target: mount('<div data-t></div>') }),
        noMode,
      )
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Modifier comparison is exact — AltGr does not satisfy Alt.
// ---------------------------------------------------------------------------

describe('exact modifier comparison', () => {
  test('AltGr (ctrlKey+altKey) does not satisfy Alt+C', () => {
    // Windows AltGr sets both ctrlKey and altKey. The Alt accelerator requires
    // ctrlKey === false, so AltGr+C must not match.
    expect(
      matchEvent(
        key({ key: 'ç', code: 'KeyC', ctrlKey: true, altKey: true, target: mount('<div data-t></div>') }),
        noMode,
      )
    ).toBeNull();
  });

  test('extra Shift does not satisfy a Shift-less accelerator', () => {
    // S without Shift in the accelerator — pressing Shift+S should not match.
    // toggleComponentsPanel is Shift+A; no command is plain Shift+S.
    expect(
      matchEvent(
        key({ key: 'S', shiftKey: true, target: mount('<div data-t></div>') }),
        noMode,
      )
    ).toBeNull();
  });

  test('Ctrl+J does not satisfy CmdOrCtrl+Shift+J (missing Shift)', () => {
    expect(matchEvent(key({ key: 'j', ctrlKey: true }), noMode)).toBe('toggleTerminal');
    // Must NOT be toggleCodeDock (which is CmdOrCtrl+Shift+J).
  });
});

// ---------------------------------------------------------------------------
// Focus-context scope terms.
// ---------------------------------------------------------------------------

describe('focus-context scope terms', () => {
  test('not-in-text-field declines inside an input', () => {
    // showStylePanel has scope ['!cms', 'not-in-text-field', 'not-in-code-editor']
    expect(
      matchEvent(key({ key: 's', target: mount('<input data-t />') }), noMode)
    ).toBeNull();
  });

  test('not-in-text-field declines inside a textarea', () => {
    expect(
      matchEvent(key({ key: 's', target: mount('<textarea data-t></textarea>') }), noMode)
    ).toBeNull();
  });

  test('not-in-text-field declines inside a contenteditable region', () => {
    expect(
      matchEvent(
        key({ key: 's', target: mount('<div contenteditable="true"><span data-t>x</span></div>') }),
        noMode,
      )
    ).toBeNull();
  });

  test('not-in-code-editor declines inside the code editor', () => {
    expect(
      matchEvent(
        key({ key: 's', target: mount('<div class="code-editor"><div data-t></div></div>') }),
        noMode,
      )
    ).toBeNull();
  });

  test('not-on-activatable declines on a button', () => {
    // editCodeForSelection has scope including 'not-on-activatable'
    expect(
      matchEvent(key({ key: 'Enter', target: mount('<button data-t>Go</button>') }), noMode)
    ).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// App-mode scope terms — both polarities.
// ---------------------------------------------------------------------------

describe('app-mode scope terms', () => {
  test('preview positive — exitPreview resolves in preview mode', () => {
    expect(matchEvent(key({ key: 'Escape' }), mode({ preview: true }))).toBe('exitPreview');
  });

  test('preview negative — !preview excludes exitPreview when not in preview', () => {
    expect(matchEvent(key({ key: 'Escape' }), noMode)).toBe('clearSelection');
  });

  test('code-dock positive — toggleCodeFullscreen resolves only when code dock is open', () => {
    const e = key({ key: 'Enter', metaKey: true, shiftKey: true });
    expect(matchEvent(e, mode({ codeDock: true }))).toBe('toggleCodeFullscreen');
    expect(matchEvent(e, mode({ codeDock: false }))).toBeNull();
  });

  test('code-fullscreen positive — exitCodeFullscreen resolves only in fullscreen', () => {
    const e = key({ key: 'Escape' });
    expect(matchEvent(e, mode({ codeFullscreen: true }))).toBe('exitCodeFullscreen');
    expect(matchEvent(e, noMode)).toBe('clearSelection');
  });

  test('drilled-in positive — backOutOfComponent resolves when drilled in', () => {
    const e = key({ key: 'Escape', target: mount('<div data-t></div>') });
    expect(matchEvent(e, mode({ drilledIn: true }))).toBe('backOutOfComponent');
    expect(matchEvent(e, noMode)).toBe('clearSelection');
  });

  test('!cms — deleteElement declines when CMS is open', () => {
    const e = key({ key: 'Delete', target: mount('<div data-t></div>') });
    expect(matchEvent(e, mode({ cms: true }))).toBeNull();
    expect(matchEvent(e, noMode)).toBe('deleteElement');
  });

  test('commandIsActive reflects both polarities for the preview term', () => {
    expect(commandIsActive('exitPreview', document, mode({ preview: true }))).toBe(true);
    expect(commandIsActive('exitPreview', document, mode({ preview: false }))).toBe(false);
  });

  test('commandIsActive reflects both polarities for the code-dock term', () => {
    expect(commandIsActive('toggleCodeFullscreen', document, mode({ codeDock: true }))).toBe(true);
    expect(commandIsActive('toggleCodeFullscreen', document, mode({ codeDock: false }))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Modal — derived from the document (role + aria-modal, ADR-0008).
// ---------------------------------------------------------------------------

describe('modal derived from the document', () => {
  test('role=dialog with aria-modal is modal', () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBeNull();
  });

  test('role=dialog without aria-modal is NOT modal (floating code window case)', () => {
    // The floating code window is a non-modal dialog — draggable, no backdrop,
    // canvas behind it stays live. Declaring aria-modal would be false.
    document.body.innerHTML = '<div role="dialog"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBe('backOutOfComponent');
  });

  test('role=alertdialog with aria-modal is modal', () => {
    document.body.innerHTML = '<div role="alertdialog" aria-modal="true"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBeNull();
  });

  test('role=menu is NOT modal (dropdown popup case)', () => {
    // A dropdown should not stop Escape from exiting preview.
    document.body.innerHTML = '<div role="menu"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBe('backOutOfComponent');
  });

  test('style-panel popover (role=dialog, no aria-modal) is NOT modal', () => {
    // Named behaviour change 1 corollary: the nine style-panel popovers carry
    // role="dialog" but not aria-modal="true", so they do not silence Escape.
    document.body.innerHTML = '<div role="dialog"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBe('backOutOfComponent');
  });

  test('style-panel modal dialog (role=dialog, aria-modal=true) IS modal', () => {
    // Named behaviour change 1: the five style-panel modal dialogs (clip-path,
    // object-position, grid-settings, background-layer, easing) now block Escape.
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBeNull();
  });

  test('floating code window open, focus outside it — Escape backs out of component', () => {
    // Named behaviour change 2: code window is role=dialog without aria-modal, so
    // focus outside it sees no modal guard and backOutOfComponent resolves.
    document.body.innerHTML = '<div role="dialog"></div><div data-t></div>';
    expect(
      matchEvent(
        key({ key: 'Escape', target: document.querySelector('[data-t]')! }),
        mode({ drilledIn: true }),
      )
    ).toBe('backOutOfComponent');
  });

  test('!modal allows backOutOfComponent when nothing is open', () => {
    expect(
      matchEvent(
        key({ key: 'Escape', target: mount('<div data-t></div>') }),
        mode({ drilledIn: true }),
      )
    ).toBe('backOutOfComponent');
  });

  test('commandIsActive also sees the modal overlay', () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    // backOutOfComponent scope: ['drilled-in', '!preview', '!modal', ...]
    expect(
      commandIsActive('backOutOfComponent', document, mode({ drilledIn: true }))
    ).toBe(false);
    document.body.innerHTML = '';
    expect(
      commandIsActive('backOutOfComponent', document, mode({ drilledIn: true }))
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// document target — resolves the same command a real keypress would.
// ---------------------------------------------------------------------------

describe('document target resolves correctly', () => {
  test('S with document target resolves showStylePanel (no text field)', () => {
    expect(matchEvent(key({ key: 's', target: document }), noMode)).toBe('showStylePanel');
  });

  test('Delete with document target resolves deleteElement', () => {
    expect(matchEvent(key({ key: 'Delete', target: document }), noMode)).toBe('deleteElement');
  });
});

// ---------------------------------------------------------------------------
// Eventless entry point agrees with the resolver.
// ---------------------------------------------------------------------------

describe('commandIsActive agrees with matchEvent', () => {
  test('toggleCodeDock is active for any target and any mode (unscoped)', () => {
    // Unscoped command — active for any target and mode.
    expect(commandIsActive('toggleCodeDock', document, noMode)).toBe(true);
    expect(commandIsActive('toggleCodeDock', null, noMode)).toBe(true);
  });

  test('toggleCodeFullscreen agrees: active iff codeDock is true', () => {
    const inDock = mode({ codeDock: true });
    const notInDock = noMode;

    // Resolver matches the key only when mode agrees.
    const e = key({ key: 'Enter', metaKey: true, shiftKey: true });
    expect(matchEvent(e, inDock)).toBe('toggleCodeFullscreen');
    expect(matchEvent(e, notInDock)).toBeNull();

    // Eventless entry point agrees.
    expect(commandIsActive('toggleCodeFullscreen', document, inDock)).toBe(true);
    expect(commandIsActive('toggleCodeFullscreen', document, notInDock)).toBe(false);
  });

  test('commandIsActive returns false for an unknown id', () => {
    expect(commandIsActive('nonExistentCommand', document, noMode)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// devOnly commands do not resolve in a production build.
// ---------------------------------------------------------------------------

describe('devOnly commands', () => {
  test('devOnly commands resolve in a dev build (default in tests)', () => {
    // In Vitest, import.meta.env.DEV is true by default.
    expect(matchEvent(key({ key: 'r', metaKey: true }), noMode)).toBe('reloadAllCode');
    expect(commandIsActive('reloadAllCode', document, noMode)).toBe(true);
  });

  test('devOnly commands do not resolve when DEV is false', () => {
    const rawEnv: unknown = import.meta.env;
    if (typeof rawEnv !== 'object') throw new Error('no env');
    if (rawEnv === null) throw new Error('no env');
    const env = rawEnv as { DEV: boolean };
    const savedDev = env.DEV;
    env.DEV = false;
    try {
      expect(matchEvent(key({ key: 'r', metaKey: true }), noMode)).toBeNull();
      expect(commandIsActive('reloadAllCode', document, noMode)).toBe(false);
    } finally {
      env.DEV = savedDev;
    }
  });
});

// ---------------------------------------------------------------------------
// Dock toggle proof surface — behaviours the old listener had.
// ---------------------------------------------------------------------------

describe('dock toggles', () => {
  test('CmdOrCtrl+J (metaKey) resolves toggleTerminal', () => {
    expect(matchEvent(key({ key: 'j', metaKey: true }), noMode)).toBe('toggleTerminal');
  });

  test('CmdOrCtrl+J (ctrlKey) resolves toggleTerminal', () => {
    expect(matchEvent(key({ key: 'j', ctrlKey: true }), noMode)).toBe('toggleTerminal');
  });

  test('Ctrl+` resolves toggleTerminal', () => {
    expect(matchEvent(key({ key: '`', ctrlKey: true }), noMode)).toBe('toggleTerminal');
  });

  test('CmdOrCtrl+Shift+J resolves toggleCodeDock', () => {
    expect(
      matchEvent(key({ key: 'J', metaKey: true, shiftKey: true }), noMode)
    ).toBe('toggleCodeDock');
  });

  test('CmdOrCtrl+Shift+H resolves hideElement', () => {
    expect(
      matchEvent(key({ key: 'H', metaKey: true, shiftKey: true }), noMode)
    ).toBe('hideElement');
  });

  test('CmdOrCtrl+F resolves focusStructureSearch', () => {
    expect(matchEvent(key({ key: 'f', metaKey: true }), noMode)).toBe('focusStructureSearch');
  });

  test('CmdOrCtrl+E still resolves insert', () => {
    expect(matchEvent(key({ key: 'e', metaKey: true }), noMode)).toBe('insert');
  });

  test('toggleTerminal and toggleCodeDock are unscoped — resolve inside a text field', () => {
    const input = mount('<input data-t />');
    expect(matchEvent(key({ key: 'j', metaKey: true, target: input }), noMode)).toBe('toggleTerminal');
    expect(
      matchEvent(key({ key: 'J', metaKey: true, shiftKey: true, target: input }), noMode)
    ).toBe('toggleCodeDock');
  });

  test('toggleTerminal resolves with the dock itself focused', () => {
    const dock = mount('<div class="code-editor"><div data-t></div></div>');
    expect(matchEvent(key({ key: 'j', metaKey: true, target: dock }), noMode)).toBe('toggleTerminal');
  });
});

// ---------------------------------------------------------------------------
// Escape three-handler precedence (absorbed from isCodeFullscreenEscape, #153).
// Scopes: exitPreview=['preview','!modal'], exitCodeFullscreen=['code-fullscreen','!preview','!modal'],
//         backOutOfComponent=['drilled-in','!preview','!modal','!code-fullscreen','not-in-text-field'].
// ---------------------------------------------------------------------------

describe('Escape handler precedence by declared scope', () => {
  test('preview wins over code-fullscreen — exitPreview resolves, not exitCodeFullscreen', () => {
    expect(
      matchEvent(key({ key: 'Escape' }), mode({ preview: true, codeFullscreen: true }))
    ).toBe('exitPreview');
  });

  test('preview wins over drilled-in — exitPreview resolves, not backOutOfComponent', () => {
    expect(
      matchEvent(
        key({ key: 'Escape', target: mount('<div data-t></div>') }),
        mode({ preview: true, drilledIn: true }),
      )
    ).toBe('exitPreview');
  });

  test('code-fullscreen gates out drilled-in — exitCodeFullscreen resolves, not backOutOfComponent', () => {
    expect(
      matchEvent(
        key({ key: 'Escape', target: mount('<div data-t></div>') }),
        mode({ codeFullscreen: true, drilledIn: true }),
      )
    ).toBe('exitCodeFullscreen');
  });

  test('modal blocks all three — none resolve when a modal dialog is open', () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div><div data-t></div>';
    const target = document.querySelector('[data-t]')!;
    expect(matchEvent(key({ key: 'Escape', target }), mode({ preview: true }))).toBeNull();
    expect(matchEvent(key({ key: 'Escape', target }), mode({ codeFullscreen: true }))).toBeNull();
    expect(matchEvent(key({ key: 'Escape', target }), mode({ drilledIn: true }))).toBeNull();
  });

  test('deselects when no other Escape mode is active', () => {
    expect(matchEvent(key({ key: 'Escape' }), noMode)).toBe('clearSelection');
  });
});

// ---------------------------------------------------------------------------
// Absorbed fullscreen-toggle predicate — previously isCodeFullscreenToggle.
// ---------------------------------------------------------------------------

describe('toggleCodeFullscreen (absorbed from isCodeFullscreenToggle)', () => {
  test('⌘⇧Enter resolves when the code dock is open', () => {
    expect(
      matchEvent(key({ key: 'Enter', metaKey: true, shiftKey: true }), mode({ codeDock: true }))
    ).toBe('toggleCodeFullscreen');
  });

  test('Ctrl+Shift+Enter resolves when the code dock is open', () => {
    expect(
      matchEvent(key({ key: 'Enter', ctrlKey: true, shiftKey: true }), mode({ codeDock: true }))
    ).toBe('toggleCodeFullscreen');
  });

  test('does nothing when the code dock is closed', () => {
    expect(
      matchEvent(key({ key: 'Enter', metaKey: true, shiftKey: true }), noMode)
    ).toBeNull();
  });

  test('⌘Enter (no Shift) does not match', () => {
    expect(
      matchEvent(key({ key: 'Enter', metaKey: true }), mode({ codeDock: true }))
    ).not.toBe('toggleCodeFullscreen');
  });

  test('plain Enter does not match', () => {
    expect(
      matchEvent(key({ key: 'Enter' }), mode({ codeDock: true }))
    ).not.toBe('toggleCodeFullscreen');
  });
});
