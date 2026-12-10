// Registry validation (#147): every problem in the shortcut registry that is
// decidable without reading a line of app source.
//
// It lives here rather than beside the registry because `shared/` is in
// `build.files` and would ship this to every user. It is a development check;
// the data it checks is the thing the app needs at runtime.
//
// It takes the registry as an argument and answers deterministically, so the
// failure messages can be tested against fixture registries rather than only
// observed on the real one. The one thing it reaches for itself is `CATEGORIES`,
// because that export *is* the definition of a category — a fixture that named
// its own would be checking against itself.
//
// The message is the deliverable: a collision names both commands, both
// accelerators raw and normalised, the conditions under which both can hear the
// key, and the two resolutions — so that fixing it needs no re-derivation of
// the analysis that found it.
//
// What it cannot see is applicability. Two commands that both need a node
// selected are no less in conflict for it, which is why scope is a closed
// vocabulary and applicability is deliberately outside it.

import { CATEGORIES, type Shortcut } from '../../../shared/shortcuts/registry.ts';

/**
 * A registry entry as this check reads it — the registry's own typedef rather
 * than a copy, so that a change to the schema reaches this file.
 */
export type RegistryCommand = Shortcut;

export type RegistryProblemKind =
  /** Two commands take the same combination somewhere both can hear it. */
  | 'collision'
  /** `Alt` on a key with no `Key*`/`Digit*` code to match against (ADR-0004). */
  | 'alt-without-physical-key'
  /** `Shift` on a key whose `e.key` Shift rewrites (ADR-0004). */
  | 'shift-rewrites-key'
  /** An accelerator string this check cannot read as modifiers plus one key. */
  | 'accelerator-unparseable'
  /** A command with no binding at all, which is not a command. */
  | 'no-bindings'
  /** Two entries sharing an id, so one of them is unreachable. */
  | 'duplicate-id'
  /** A `category` that is not in `CATEGORIES`. */
  | 'unknown-category'
  /** A `scope` term outside the closed vocabulary. */
  | 'unknown-scope-term'
  /** A focus-context term carried positively, on an axis that only subtracts. */
  | 'scope-term-polarity';

export type RegistryProblem = {
  kind: RegistryProblemKind;
  /** The commands the problem is about — two for a collision, one otherwise. */
  ids: string[];
  /** The failure message, written to teach the rule rather than just refuse. */
  message: string;
};

/** The focus-context axis: negative only, because being *in* one is widget-local. */
const FOCUS_CONTEXT_TERMS = ['not-in-text-field', 'not-in-code-editor', 'not-on-activatable'];

/** The app-mode axis: either polarity. */
const APP_MODE_TERMS = ['preview', 'cms', 'code-dock', 'code-fullscreen', 'drilled-in', 'modal', 'design-system'];

/**
 * The platforms an accelerator is compared on. `CmdOrCtrl` means a different
 * physical key on each, so a pair colliding only on Windows has to be caught on
 * a Mac developer's machine — which it is, by checking every platform rather
 * than the one the check happens to run on.
 */
const PLATFORMS = [
  { label: 'macOS', cmdOrCtrl: 'Cmd' },
  { label: 'Windows and Linux', cmdOrCtrl: 'Ctrl' },
] as const;

export function validateRegistry(commands: readonly RegistryCommand[]): RegistryProblem[] {
  return [...integrityProblems(commands), ...collisionProblems(commands)];
}

// ---------------------------------------------------------------------------
// Integrity: ids, categories, scope terms, accelerator notation.
// ---------------------------------------------------------------------------

function integrityProblems(commands: readonly RegistryCommand[]): RegistryProblem[] {
  const problems: RegistryProblem[] = [];
  const categories = new Set(CATEGORIES.map((category) => category.id));
  const seen = new Set<string>();

  for (const command of commands) {
    const { id } = command;

    if (seen.has(id)) {
      problems.push({ kind: 'duplicate-id', ids: [id], message: duplicateId(id) });
    }
    seen.add(id);

    if (!categories.has(command.category)) {
      problems.push({
        kind: 'unknown-category',
        ids: [id],
        message: unknownCategory(id, command.category),
      });
    }

    for (const term of command.scope ?? []) {
      const problem = scopeTermProblem(id, term);
      if (problem) problems.push(problem);
    }

    if (command.keys.length === 0) {
      problems.push({ kind: 'no-bindings', ids: [id], message: noBindings(id) });
    }

    for (const raw of command.keys) {
      problems.push(...notationProblems(id, raw));
    }
  }

  return problems;
}

function scopeTermProblem(id: string, raw: string): RegistryProblem | null {
  const { term, negated } = parseScopeTerm(raw);
  if (APP_MODE_TERMS.includes(term)) return null;
  if (FOCUS_CONTEXT_TERMS.includes(term)) {
    if (!negated) return null;
    return { kind: 'scope-term-polarity', ids: [id], message: scopeTermPolarity(id, raw) };
  }
  return { kind: 'unknown-scope-term', ids: [id], message: unknownScopeTerm(id, raw) };
}

function notationProblems(id: string, raw: string): RegistryProblem[] {
  const accelerator = parseAccelerator(raw);
  if (!accelerator) {
    return [{ kind: 'accelerator-unparseable', ids: [id], message: unparseable(id, raw) }];
  }

  const problems: RegistryProblem[] = [];
  const { modifiers, key } = accelerator;

  // ADR-0004: Option and AltGr produce a character, so a binding held by either
  // is matched on `e.code` — and only a letter or a digit has a code to be
  // matched against.
  const characterProducing = modifiers.has('Alt') || modifiers.has('AltGr');
  if (characterProducing && key.kind !== 'letter' && key.kind !== 'digit') {
    problems.push({
      kind: 'alt-without-physical-key',
      ids: [id],
      message: altWithoutPhysicalKey(id, raw, key.value),
    });
  }

  // ADR-0004: Shift rewrites `e.key` on digits and punctuation, and everything
  // but an Alt binding is matched on `e.key`. On a letter it only changes case,
  // which a case-insensitive comparison absorbs.
  if (modifiers.has('Shift') && (key.kind === 'digit' || key.kind === 'punctuation')) {
    problems.push({
      kind: 'shift-rewrites-key',
      ids: [id],
      message: shiftRewritesKey(id, raw, key),
    });
  }

  return problems;
}

// ---------------------------------------------------------------------------
// Collisions.
// ---------------------------------------------------------------------------

/** One command's one binding, as compared on one platform. */
type Binding = { command: RegistryCommand; raw: string; normalised: string };

function collisionProblems(commands: readonly RegistryCommand[]): RegistryProblem[] {
  const problems: RegistryProblem[] = [];
  // One pair of bindings meeting on both platforms is one defect with one fix,
  // so it is reported against the first platform that shows it. Two commands
  // meeting on *different* bindings are reported once each, because each pair
  // has to be resolved on its own.
  const reported = new Set<string>();

  for (const platform of PLATFORMS) {
    const byCombination = new Map<string, Binding[]>();

    for (const command of commands) {
      for (const raw of command.keys) {
        const accelerator = parseAccelerator(raw);
        // An accelerator that does not parse is already reported as such, and
        // guessing at what it meant would invent a collision.
        if (!accelerator) continue;
        const normalised = normalise(accelerator, platform.cmdOrCtrl);
        const bindings = byCombination.get(normalised) ?? [];
        bindings.push({ command, raw, normalised });
        byCombination.set(normalised, bindings);
      }
    }

    for (const bindings of byCombination.values()) {
      for (let i = 0; i < bindings.length; i++) {
        for (let j = i + 1; j < bindings.length; j++) {
          const a = bindings[i];
          const b = bindings[j];
          // The bindings of one command are interchangeable by definition, so
          // two of them landing on the same combination is redundancy, not a
          // collision.
          if (a.command.id === b.command.id) continue;
          if (!scopesIntersect(a.command, b.command)) continue;

          const pair = `${a.command.id} ${a.raw} ${b.command.id} ${b.raw}`;
          if (reported.has(pair)) continue;
          reported.add(pair);

          problems.push({
            kind: 'collision',
            ids: [a.command.id, b.command.id],
            message: collision(a, b, platform.label),
          });
        }
      }
    }
  }

  return problems;
}

/**
 * Two scopes intersect unless some term appears in both with opposite polarity.
 * Everything else overlaps: a term one command states and the other does not is
 * a condition the second does not care about, so there is a state satisfying
 * both — which is exactly what a collision needs.
 */
function scopesIntersect(a: RegistryCommand, b: RegistryCommand): boolean {
  const theirs = new Map(
    (b.scope ?? []).map((raw) => {
      const { term, negated } = parseScopeTerm(raw);
      return [term, negated] as const;
    })
  );
  for (const raw of a.scope ?? []) {
    const { term, negated } = parseScopeTerm(raw);
    if (theirs.has(term) && theirs.get(term) !== negated) return false;
  }
  return true;
}

/**
 * The conditions under which both commands can hear the key: every term either
 * declares, since a scope is a conjunction and the states they share are the
 * ones satisfying all of them. Empty when neither declares a scope — the pair
 * collides everywhere.
 */
function overlappingScope(a: RegistryCommand, b: RegistryCommand): string[] {
  const terms: string[] = [];
  for (const raw of [...(a.scope ?? []), ...(b.scope ?? [])]) {
    if (!terms.includes(raw)) terms.push(raw);
  }
  return terms;
}

function parseScopeTerm(raw: string): { term: string; negated: boolean } {
  return raw.startsWith('!') ? { term: raw.slice(1), negated: true } : { term: raw, negated: false };
}

// ---------------------------------------------------------------------------
// Accelerator notation.
// ---------------------------------------------------------------------------

/**
 * What the accelerator's key is, which is what decides both notation rules:
 * only a letter or a digit has a `Key*`/`Digit*` code, and only a digit or
 * punctuation has its `e.key` rewritten by Shift.
 */
type KeyKind = 'letter' | 'digit' | 'punctuation' | 'named';

/** An accelerator's key, canonicalised — `a` and `A` are one key, `Esc` is `Escape`. */
type AcceleratorKey = { kind: KeyKind; value: string };

/** An accelerator read apart: its modifiers, and the one key they are held with. */
type Accelerator = { modifiers: Set<string>; key: AcceleratorKey };

/**
 * Electron's modifier spellings, collapsed onto one name each. `CmdOrCtrl`
 * stays its own name rather than resolving here, because which key it means is
 * a question only a platform can answer.
 */
const MODIFIER_ALIASES: Record<string, string> = {
  command: 'Cmd',
  cmd: 'Cmd',
  control: 'Ctrl',
  ctrl: 'Ctrl',
  commandorcontrol: 'CmdOrCtrl',
  cmdorctrl: 'CmdOrCtrl',
  alt: 'Alt',
  option: 'Alt',
  altgr: 'AltGr',
  shift: 'Shift',
  super: 'Super',
  meta: 'Super',
};

/** Electron's named keys, canonicalised where it accepts two spellings. */
const NAMED_KEYS: Record<string, string> = {
  plus: 'Plus',
  space: 'Space',
  tab: 'Tab',
  capslock: 'Capslock',
  numlock: 'Numlock',
  scrolllock: 'Scrolllock',
  backspace: 'Backspace',
  delete: 'Delete',
  insert: 'Insert',
  return: 'Enter',
  enter: 'Enter',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  escape: 'Escape',
  esc: 'Escape',
  printscreen: 'PrintScreen',
};

/** `F1` through `F24`, the range Electron accepts. */
const FUNCTION_KEY = /^f([1-9]|1\d|2[0-4])$/;

/** The numeric keypad — `num0`–`num9` and the operator keys. */
const NUMPAD_KEY = /^num(?:[0-9]|dec|add|sub|mult|div)$/;

/** A key written as the character it produces, which Shift is free to rewrite. */
const PUNCTUATION = /^[~!@#$%^&*()_+\-=[\]{}\\|;:'",.<>/?`]$/;

/** A fixed order, so that modifier order in the source cannot change a verdict. */
const MODIFIER_ORDER = ['Cmd', 'Ctrl', 'Alt', 'AltGr', 'Shift', 'Super'];

/**
 * An accelerator as modifiers plus exactly one key, or null when it is not
 * something this check can read — which is itself a reported problem, because a
 * binding nothing can parse is a binding nothing can match.
 */
function parseAccelerator(raw: string): Accelerator | null {
  const tokens = raw.split('+');
  const modifiers = new Set<string>();
  let key: AcceleratorKey | null = null;

  for (const token of tokens) {
    if (token === '') return null;
    const modifier = MODIFIER_ALIASES[token.toLowerCase()];
    if (modifier) {
      modifiers.add(modifier);
      continue;
    }
    // Two keys is as unreadable as none: nothing says which one to compare.
    if (key) return null;
    key = classifyKey(token);
    if (!key) return null;
  }

  return key ? { modifiers, key } : null;
}

function classifyKey(token: string): AcceleratorKey | null {
  if (/^[A-Za-z]$/.test(token)) return { kind: 'letter', value: token.toUpperCase() };
  if (/^[0-9]$/.test(token)) return { kind: 'digit', value: token };
  if (PUNCTUATION.test(token)) return { kind: 'punctuation', value: token };
  const lower = token.toLowerCase();
  if (NAMED_KEYS[lower]) return { kind: 'named', value: NAMED_KEYS[lower] };
  if (FUNCTION_KEY.test(lower)) return { kind: 'named', value: lower.toUpperCase() };
  if (NUMPAD_KEY.test(lower)) return { kind: 'named', value: lower };
  return null;
}

/**
 * The physical combination an accelerator resolves to on one platform: a fixed
 * modifier order with `CmdOrCtrl` expanded, so that `Shift+CmdOrCtrl+Z` and
 * `CmdOrCtrl+Shift+Z` are one combination and not two.
 */
function normalise(accelerator: Accelerator, cmdOrCtrl: string): string {
  const modifiers = new Set(
    [...accelerator.modifiers].map((modifier) => (modifier === 'CmdOrCtrl' ? cmdOrCtrl : modifier))
  );
  const ordered = MODIFIER_ORDER.filter((modifier) => modifiers.has(modifier));
  return [...ordered, accelerator.key.value].join('+');
}

// ---------------------------------------------------------------------------
// Messages.
// ---------------------------------------------------------------------------

function collision(a: Binding, b: Binding, platform: string): string {
  const overlap = overlappingScope(a.command, b.command);
  const conditions = overlap.length
    ? `Both hear that combination while: ${overlap.join(', ')}.`
    : 'Both hear that combination under every condition — neither declares a scope.';

  return [
    `${a.command.id} and ${b.command.id} both take ${a.normalised} on ${platform}, and their scopes intersect.`,
    '',
    `  ${bindingLine(a)}`,
    `  ${bindingLine(b)}`,
    '',
    conditions,
    '',
    'A collision is always a defect, never an acknowledged exception, and has exactly two',
    'resolutions: separate the scopes, so that no state lets both commands hear the key — or',
    'merge the pair into the one command it always was, if they are the same action arriving',
    'two ways.',
  ].join('\n');
}

/** One side of a collision, as the message's indented middle two lines. */
function bindingLine({ command, raw, normalised }: Binding): string {
  const scope = command.scope?.length ? command.scope.join(', ') : 'none declared';
  return `${command.id} — "${command.label}" — ${raw} → ${normalised} — scope: ${scope}`;
}

function duplicateId(id: string): string {
  return [
    `"${id}" is declared twice. Ids are what the registry is looked up by — the native menu,`,
    'the shortcut tooltip and every call site resolve a command by id — so a second entry under',
    'the same id is an entry nothing can ever reach.',
  ].join(' ');
}

function noBindings(id: string): string {
  return [
    `${id} declares no keys. A command is an action with at least one key binding, so an entry`,
    'with none is not one: it has no accelerator for the native menu or the shortcut tooltip to',
    'show, and nothing a keypress could ever resolve to. Give it a binding, or drop the entry.',
  ].join(' ');
}

function unknownCategory(id: string, category: string): string {
  return [
    `${id}: category "${category}" is not one of the registry's categories`,
    `(${CATEGORIES.map((each) => each.id).join(', ')}). The shortcuts panel renders the categories`,
    'in order and regroups the commands under them, so a command in a category that does not',
    'exist is a command nobody can find.',
  ].join(' ');
}

function unknownScopeTerm(id: string, raw: string): string {
  return [
    `${id}: scope term "${raw}" is not in the vocabulary. Scope is a closed set — focus context`,
    `(${FOCUS_CONTEXT_TERMS.join(', ')}), negative only, and app mode (${APP_MODE_TERMS.join(', ')}),`,
    'either polarity, written "term" or "!term". It is closed because two commands can only be',
    'compared where the same condition is spelled the same way.',
  ].join(' ');
}

function scopeTermPolarity(id: string, raw: string): string {
  return [
    `${id}: scope term "${raw}" scopes the command *into* a focus context, and that axis only ever`,
    'subtracts. A binding that fires only inside a text field, the code editor or an activatable',
    'control is an ambient UI convention belonging to the widget it is in — mark its listener',
    `"// widget-local:" instead of adding a command. Drop the "!" if "${raw.slice(1)}" is what was`,
    'meant.',
  ].join(' ');
}

function unparseable(id: string, raw: string): string {
  return [
    `${id}: "${raw}" is not an accelerator this check can read, and an accelerator nothing can`,
    'parse is a binding nothing can match. Write modifiers and exactly one key joined by "+" —',
    'CmdOrCtrl, Cmd, Ctrl, Alt, Shift or Super, then a letter, a digit, a punctuation character, or',
    'a named key such as Enter, Escape, Delete or Backspace.',
  ].join(' ');
}

function altWithoutPhysicalKey(id: string, raw: string, key: string): string {
  return [
    `${id}: "${raw}" holds Alt on a key with no physical-key answer. Option produces a character,`,
    'so an Alt accelerator is the one shape matched on e.code (KeyC, Digit1) — and only a letter or',
    `a digit has a code to compare "${key}" against. Matching it on e.key is no alternative either,`,
    'because Option has already rewritten that. See ADR-0004; bind the command to an Alt letter or',
    'digit, or to a different modifier.',
  ].join(' ');
}

function shiftRewritesKey(id: string, raw: string, key: AcceleratorKey): string {
  return [
    `${id}: "${raw}" holds Shift on a ${key.kind} key, where Shift rewrites e.key — Shift+1 arrives`,
    `as "!", never as "1". Every accelerator but an Alt one is matched on e.key, so "${raw}" could`,
    'never fire. See ADR-0004; bind the command to the character Shift actually produces, to a',
    'letter, where Shift only changes case, or to a named key.',
  ].join(' ');
}
