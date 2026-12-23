// --- Asking the page itself ------------------------------------------------
// The style panel's questions about a node, answered by the rendered page.
import { ATTR, MSG } from '../shared/canvasProtocol.js';
import { DESIGN_STYLE_ID } from './frameMode.js';
import { elementsForPath, ownClasses } from './nodeMeasures.js';
import { isMapped, PATH_ATTR } from './pageModel.js';

const identityOf = (el: Element) => ({
  tag: el.tagName.toLowerCase(),
  id: el.id || null,
  classes: ownClasses(el),
  attributes: Object.fromEntries(
    [...el.attributes]
      .filter((a) => a.name !== PATH_ATTR && a.name !== ATTR.canvasHidden)
      .map((a) => [a.name, a.value]),
  ),
});

/** Answer the app's MSG.query about one node (or, with no node, the page). */
export const answerQuery = (d: { id: number; path?: string; compute?: unknown[]; props?: unknown[]; selectors?: string[]; documentProperty?: string }) => {
  const els = typeof d.path === 'string' ? elementsForPath(d.path) : [];
  const matched: Record<string, boolean | null> = {};
  // What a value actually resolves to ON THIS ELEMENT. `var(--background)`
  // means nothing in the app's own document — the panel painted it there
  // and got transparent — and it can mean different things on two elements
  // of the same page (a theme class, a container query, a colour scheme).
  // Only the page can say, so it is asked: a throwaway span in the element
  // inherits its custom properties, takes the value as a colour, and the
  // engine hands back the computed one.
  const computed: Record<string, string | null> = {};
  const wanted: unknown[] = Array.isArray(d.compute) ? d.compute : [];
  // No element named, or none found: the colour question is about the page
  // rather than about a node. That is what the variables panel asks — a value
  // is the same colour wherever it is written, and the custom properties it
  // leans on are declared on :root, which is this element. Only `compute`
  // takes this fallback. The `props` reads below are ABOUT a node, and
  // answering them from the root would be answering a different question.
  // `documentProperty` is the other page-level read: a custom property such
  // as `--site-columns`, taken from the document even when nothing is selected.
  const host = els[0] || document.documentElement;
  if (wanted.length && host) {
    const probe = document.createElement('span');
    probe.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
    host.appendChild(probe);
    for (const value of wanted) {
      if (typeof value !== 'string') continue;
      try {
        // A sentinel first: assigning a value the engine rejects leaves the
        // previous one in place, and reading that back would report a
        // colour the value never had.
        probe.style.color = 'rgb(1, 2, 3)';
        probe.style.color = value;
        computed[value] = probe.style.color === 'rgb(1, 2, 3)' ? null : getComputedStyle(probe).color;
      } catch {
        computed[value] = null;
      }
    }
    probe.remove();
  }
  // What the element's style ACTUALLY is for a property nothing in the panel
  // sets — inherited from a parent, painted by a `*` rule the panel can't see
  // past a component edge, or a user-agent default. The panel highlights that
  // value in its dropdowns so an unset control still shows what's on the page.
  const computedProps: Record<string, string | null> = {};
  const props: unknown[] = Array.isArray(d.props) ? d.props : [];
  const firstEl = els[0];
  if (props.length && firstEl) {
    // Design mode paints its own `cursor` over the page (ensureDesignStyle, in
    // frameMode.ts), so the page's own cursor is hidden behind it. Lift that
    // sheet for the read and put it straight back — nothing paints in between,
    // and otherwise those elements would report design mode's cursor.
    const designStyle = document.getElementById(DESIGN_STYLE_ID);
    try {
      if (designStyle instanceof HTMLStyleElement) designStyle.disabled = true;
      const cs = getComputedStyle(firstEl);
      for (const prop of props) {
        if (typeof prop !== 'string') continue;
        computedProps[prop] = cs.getPropertyValue(prop) || null;
      }
    } catch {
      // A detached or cross-document element answers nothing; the panel
      // falls back to its own defaults.
    } finally {
      if (designStyle instanceof HTMLStyleElement) designStyle.disabled = false;
    }
  }
  let documentValue: string | null = null;
  if (typeof d.documentProperty === 'string' && d.documentProperty !== '') {
    try {
      documentValue = getComputedStyle(document.documentElement).getPropertyValue(d.documentProperty);
    } catch {
      documentValue = '';
    }
  }
  for (const sel of d.selectors || []) {
    try {
      // Any of the element's occurrences matching counts — a loop child is
      // one node in the tree and many elements on the page.
      matched[sel] = els.some((el) => el.matches(sel));
    } catch {
      matched[sel] = null; // not a selector this engine accepts
    }
  }
  window.parent.postMessage(
    {
      type: MSG.queryResult,
      id: d.id,
      ready: isMapped(),
      found: els.length > 0,
      computed,
      computedProps,
      ...(typeof d.documentProperty === 'string' ? { documentValue } : {}),
      identity: firstEl ? identityOf(firstEl) : null,
      matched,
    },
    '*',
  );
};
