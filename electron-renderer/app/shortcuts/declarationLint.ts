// The declaration lint's scanner (#146): every app-wide listener has to say
// what its binding is. This is the half that reads source text; pointing it at
// the real trees is the test that imports it.
//
// It is a census, not an analysis (ADR-0005). It never reads a handler body, so
// it stays a line scan needing no parser — which matters because most of the
// files holding app-wide listeners are .tsx, and only TypeScript itself could
// parse those. The one thing it works out is where a registration starts; what
// the binding *is* comes from the marker, because only a person knows that.
//
// It fails closed. A registration it cannot read is reported rather than
// skipped: a lint that silently misses cases is worse than none, because it is
// trusted.

/** What a marker says the listener carries. `key-relay` is legal only in `electron/`. */
export type Marker = 'global-shortcut' | 'widget-local' | 'key-relay';

export type DeclarationProblemKind =
  /** An app-wide `keydown` registration nobody classified. */
  | 'undeclared'
  /** A marker with nothing after it — a checkbox, not information. */
  | 'reason-missing'
  /** `key-relay` under a tree where every listener does carry a binding. */
  | 'relay-outside-electron'
  /** A registration whose event is not a literal, so the census cannot place it. */
  | 'event-unreadable';

export type DeclarationProblem = {
  path: string;
  /** 1-based, the line the registration starts on. */
  line: number;
  kind: DeclarationProblemKind;
  /** The failure message, written to teach the rule rather than just refuse. */
  message: string;
};

/**
 * A registration on the app's own `window` or `document` — including the
 * `document` reached through `window`. A receiver reached through anything else
 * — an element, another frame's window — is element-bound and none of this
 * check's business, which is the whole reason "app-wide listener" is a separate
 * term from "global shortcut".
 */
const REGISTRATION =
  /(?<![\w$.])(?:window\s*\??\.\s*)?(?:window|document)\s*\??\.\s*addEventListener\s*\(/g;

const HOOK_REGISTRATION = /(?<![\w$.])useDomListener\s*\(/g;

const HOOK_TARGET = /^\s*\(\)\s*=>\s*\(?[^,()]*?\b(?:window|document)\b[^,()]*\)?\s*,/;

const MARKERS: readonly Marker[] = ['global-shortcut', 'widget-local', 'key-relay'];

/**
 * A marker and what follows it. The colon is optional here so that a bare
 * marker word is caught as a marker missing its reason rather than as no
 * marker at all — both fail, but only one of them says the useful thing.
 */
const MARKER = new RegExp(`(?<![\\w-])(${MARKERS.join('|')})(:?)([^\\n]*)`);

/** A line comment opener, discounting the `//` of a URL. */
const LINE_COMMENT = /(?<!:)\/\//;

/** `keyup` is deliberately out of scope — see ADR-0005. */
const SCANNED_EVENT = 'keydown';

/** How far past the opening paren the event name may sit — it is often a line or two down. */
const ARGUMENT_WINDOW = 200;

export function scanDeclarations(path: string, source: string): DeclarationProblem[] {
  const lines = source.split('\n');
  const starts = lineStarts(lines);
  const relayAllowed = isElectronTree(path);
  const problems: DeclarationProblem[] = [];

  const check = (at: number, event: string | null) => {
    const index = lineIndexOf(starts, at);
    if (isCommentedOut(source.slice(starts[index], at))) return;
    const line = index + 1;
    if (event === null) {
      problems.push({ path, line, kind: 'event-unreadable', message: EVENT_UNREADABLE });
      return;
    }
    if (event !== SCANNED_EVENT) return;

    const declaration = markerFor(lines, index);
    if (!declaration) {
      problems.push({ path, line, kind: 'undeclared', message: undeclared(relayAllowed) });
    } else if (!declaration.reason) {
      problems.push({
        path,
        line,
        kind: 'reason-missing',
        message: reasonMissing(declaration.marker),
      });
    } else if (declaration.marker === 'key-relay' && !relayAllowed) {
      problems.push({ path, line, kind: 'relay-outside-electron', message: RELAY_OUTSIDE });
    }
  };

  for (const match of source.matchAll(REGISTRATION)) {
    const at = match.index ?? 0;
    check(at, eventNameAt(source, at + match[0].length));
  }

  for (const match of source.matchAll(HOOK_REGISTRATION)) {
    const at = match.index ?? 0;
    const target = HOOK_TARGET.exec(source.slice(at + match[0].length, at + match[0].length + ARGUMENT_WINDOW));
    if (!target) continue;
    check(at, eventNameAt(source, at + match[0].length + target[0].length));
  }

  return problems.sort((a, b) => a.line - b.line);
}

/**
 * The marker carrying a registration: a trailing comment on its own line, or
 * the nearest one in the unbroken run of comment lines directly above it.
 * Anything further off — past a blank line or a line of code — belongs to
 * something else, so a marker never carries two registrations by accident.
 */
function markerFor(lines: string[], index: number): { marker: Marker; reason: string } | null {
  for (let i = index; i >= 0; i--) {
    if (i < index && !isCommentLine(lines[i])) break;
    const found = MARKER.exec(lines[i]);
    if (found) {
      const [, marker, colon, rest] = found;
      // eslint-disable-next-line local/no-unvalidated-assertion
      return { marker: marker as Marker, reason: colon ? reasonOf(rest) : '' };
    }
  }
  return null;
}

/** The reason as written, minus a block comment's closing delimiter. */
function reasonOf(raw: string): string {
  return raw.replace(/\*\/\s*$/, '').trim();
}

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return LINE_COMMENT.test(trimmed) ? trimmed.startsWith('//') : /^[*]|^\/\*/.test(trimmed);
}

/** Whether the registration is itself inside a comment on its line. */
function isCommentedOut(before: string): boolean {
  return LINE_COMMENT.test(before) || /^\s*(\*|\/\*)/.test(before);
}

/**
 * The event name: the first argument's string literal, which may sit lines
 * below the paren, with a comment of its own in between. Null when the name is
 * one the census cannot follow — a variable, or an interpolated string.
 */
function eventNameAt(source: string, from: number): string | null {
  const ahead = source.slice(from, from + ARGUMENT_WINDOW).replace(/\/\/[^\n]*/g, '');
  const found = /^\s*(['"`])([^'"`\n]*)\1/.exec(ahead);
  if (found) {
    // An interpolated name is a name the census cannot follow either.
    return found[2].includes('${') ? null : found[2];
  }
  // shared/canvasProtocol EVENT.* — custom page events, never keydown (#767).
  const protocol = /^\s*(EVENT\.\w+)/.exec(ahead);
  if (protocol) return protocol[1];
  return null;
}

/**
 * The `electron/` tree itself, anchored: a nested `src/ui/electron/` is still
 * `src/**`, where every listener does carry a binding.
 */
function isElectronTree(path: string): boolean {
  return /^electron-main\//.test(path.replace(/\\/g, '/').replace(/^\.\//, ''));
}

function lineStarts(lines: string[]): number[] {
  const starts: number[] = [];
  let at = 0;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
  }
  return starts;
}

function lineIndexOf(starts: number[], at: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= at) low = mid;
    else high = mid - 1;
  }
  return low;
}

function undeclared(relayAllowed: boolean): string {
  const relay = relayAllowed
    ? ', or "// key-relay: <reason>" if it re-injects keys across a focus boundary and declares no binding of its own'
    : '';
  return [
    `an app-wide ${SCANNED_EVENT} listener with nothing saying what its binding is.`,
    `Put a marker in the comment above it: "// global-shortcut: <reason>" if the binding is a command,`,
    `dispatched through the matcher; "// widget-local: <reason>" if it is an ambient UI convention`,
    `and not registry material${relay}.`,
  ].join(' ');
}

function reasonMissing(marker: Marker): string {
  return [
    `"${marker}" with no reason after it, written as "// ${marker}: <reason>".`,
    'The reason is what makes the marker information rather than a checkbox —',
    'say what the binding is, not what the code does.',
  ].join(' ');
}

const RELAY_OUTSIDE = [
  '"// key-relay:" is legal only in electron-main/, where a listener can exist to carry keys',
  'across a focus boundary it does not own. Every listener here carries a binding of its own,',
  'so declare which: "// global-shortcut: <reason>" or "// widget-local: <reason>".',
].join(' ');

const EVENT_UNREADABLE = [
  'a listener registered on the app-wide window or document whose event is not a literal,',
  'so this census cannot tell whether it is a key listener. It reads what is written and never',
  `a handler body, so name the event in the call — "${SCANNED_EVENT}" and the rest — rather than passing it in.`,
].join(' ');
