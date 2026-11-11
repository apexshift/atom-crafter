// The frame's height, as the app needs to size the canvas to it — and the vh
// freeze that keeps that height from chasing its own tail.

// documentElement.scrollHeight is clamped to the viewport (= the iframe),
// so once the frame is stretched it can never report a smaller page — a
// one-way ratchet. Measure the body's own content height instead; the
// frozen-mode override un-stretches html/body so this reflects content.
import { CSS, DOM_ID, MSG } from '../../shared/canvasProtocol.ts';
export const reportHeight = () => {
  try {
    const body = document.body;
    let height: number;
    if (body) {
      const styles = getComputedStyle(body);
      height = body.offsetTop + body.scrollHeight + (parseFloat(styles.marginBottom) || 0);
    } else {
      height = document.documentElement.scrollHeight;
    }
    window.parent.postMessage({ type: MSG.pageHeight, height: Math.ceil(height) }, '*');
  } catch {
    /* ignore */
  }
};

// Canvas frames stretch to the full page height, which would make vh units
// (viewport = iframe) track the frame instead of a screen — a 100vh hero
// would fill the whole frame and the measured height would chase its own
// tail (every breakpoint converging to the same height). The app posts
// MSG.setVh with the breakpoint's real viewport height; we freeze vh by
// copying every rule that uses vh units into an override stylesheet with
// `Xvh` → `calc(X * var(CSS.vhVar))`, where --atom-vh is 1% of that height.
const VH_RE = /(-?\d*\.?\d+)(vh|svh|lvh|dvh)\b/g;
let overrideEl: HTMLStyleElement | null = null;
let rewriteTimer: ReturnType<typeof setTimeout> | undefined;

// A CSSRule as any of the kinds this walk cares about: a style rule
// (selectorText/style), a keyframe rule (keyText/style), a grouping rule
// (cssRules), or an @import (styleSheet). Only some of these fields exist on
// any given rule, which is exactly why every read below is optional.
type LooseRule = CSSRule & {
  selectorText?: string;
  keyText?: string;
  style?: CSSStyleDeclaration;
  cssRules?: CSSRuleList;
  styleSheet?: CSSStyleSheet;
};

let importsPending = false;

// Copies ONLY the declarations that need freezing (vh units, position:
// fixed) into the override — never whole rule bodies. Re-asserting entire
// rules at the end of the cascade would let base rules beat utility
// classes that legitimately override them later in source order.
const filterRule = (rule: LooseRule): string => {
  // An @import brings a whole stylesheet in, and its rules hang off
  // `rule.styleSheet`, not `rule.cssRules` — so a sheet reached this way was
  // invisible here. That's where a design system's `body { min-height:
  // 100svh }` usually lives, and leaving it live is what makes a stretched
  // canvas frame grow without end: svh tracks the frame, body grows, the
  // page reports a taller height, the frame stretches again.
  if (rule.type === 3 /* CSSImportRule */ || rule.styleSheet) {
    // Still loading: nothing to copy yet, and no <head> mutation will
    // announce it later, so ask for another pass.
    if (!rule.styleSheet) {
      importsPending = true;
      return '';
    }
    let inner = '';
    try {
      for (const r2 of rule.styleSheet.cssRules) inner += filterRule(r2);
    } catch {
      return ''; // cross-origin import — can't read it
    }
    if (!inner) return '';
    // Keep whatever layer it was imported into, or the copy would outrank
    // (or be outranked by) the original.
    const layer = /\blayer\(([^)]*)\)/i.exec(rule.cssText || '');
    return layer ? `@layer ${layer[1]?.trim()} {\n${inner}}\n` : inner;
  }
  const selector = rule.selectorText || rule.keyText;
  const isStyleRule = !!rule.style && !!selector;
  if (rule.cssRules && rule.cssRules.length && !isStyleRule) {
    // Grouping rule (@media, @supports, @layer, @keyframes …) — recurse.
    let inner = '';
    for (const r2 of rule.cssRules) inner += filterRule(r2);
    if (!inner) return '';
    const head = rule.cssText.slice(0, rule.cssText.indexOf('{'));
    return head + '{\n' + inner + '}\n';
  }
  if (!isStyleRule || !rule.style || !selector) return '';
  // With CSS nesting a style rule is BOTH: it has its own declarations and
  // it contains rules. Taking the grouping branch above on the strength of
  // `cssRules` alone skipped everything the rule itself declared — which is
  // exactly where `body { min-height: 100svh; > main { … } }` hides, and why
  // a frame with that in its stylesheet grew without end.
  let nested = '';
  if (rule.cssRules && rule.cssRules.length) {
    for (const r2 of rule.cssRules) nested += filterRule(r2);
  }
  let decls = '';
  for (const prop of rule.style) {
    const val = rule.style.getPropertyValue(prop);
    const prio = rule.style.getPropertyPriority(prop);
    VH_RE.lastIndex = 0;
    const hasVh = VH_RE.test(val);
    const isFixed = prop === 'position' && /fixed/.test(val);
    if (!hasVh && !isFixed) continue;
    VH_RE.lastIndex = 0;
    // position:fixed anchors to the stretched frame, so it becomes
    // absolute — headers/overlays sit at their page position instead of
    // floating mid-frame.
    const newVal = isFixed ? 'absolute' : val.replace(VH_RE, `calc($1 * var(${CSS.vhVar}, 1$2))`);
    decls += `${prop}: ${newVal}${prio ? ' !important' : ''}; `;
  }
  // Nested matches are re-emitted inside their parent, keeping the nesting
  // (and so the `&` context) they were written with.
  if (!decls && !nested) return '';
  return `${selector} { ${decls}${nested ? '\n' + nested : ''}}\n`;
};

let importRetries = 0;
const rewriteSheets = () => {
  if (!document.head) return;
  importsPending = false;
  // Un-stretch html/body so the frame's height comes from content, not
  // from the (stretched) viewport — kills height:100% feedback.
  let css = 'html, body { height: auto !important; }\n';
  for (const sheet of document.styleSheets) {
    if (sheet.ownerNode === overrideEl) continue;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // cross-origin stylesheet — can't read, leave it be
    }
    for (const rule of rules) css += filterRule(rule);
  }
  if (!overrideEl) {
    overrideEl = document.createElement('style');
    overrideEl.id = DOM_ID.vhOverride;
  }
  if (overrideEl.textContent !== css) overrideEl.textContent = css;
  if (document.head.lastElementChild !== overrideEl) document.head.appendChild(overrideEl);
  // An @import that hadn't finished loading has rules we still need, and it
  // won't touch <head> when it arrives — so nothing else would bring us
  // back. Try again shortly, a bounded number of times.
  if (importsPending && importRetries < 25) {
    importRetries += 1;
    setTimeout(rewriteSheets, 120);
  }
};

const scheduleRewrite = () => {
  clearTimeout(rewriteTimer);
  rewriteTimer = setTimeout(() => {
    rewriteSheets();
    reportHeight();
  }, 100);
};

// The app's MSG.setVh: the breakpoint's real viewport height, in px. The
// first one starts the freeze and keeps it current from then on.
let frozen = false;
export const freezeVh = (px: number) => {
  document.documentElement.style.setProperty(CSS.vhVar, px / 100 + 'px');
  if (!frozen) {
    frozen = true;
    rewriteSheets();
    // Subresources — @import among them — are done by `load`, so take one
    // more pass then even if the retries above have run out.
    window.addEventListener('load', scheduleRewrite);
    // Vite HMR injects/replaces <style> tags — keep the override current
    // (and last in the cascade).
    new MutationObserver(scheduleRewrite).observe(document.head || document.documentElement, {
      childList: true,
      subtree: true,
    });
  }
  reportHeight();
};
