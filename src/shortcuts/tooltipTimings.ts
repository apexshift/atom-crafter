// The app's one source of tooltip timings (#161, F2 #751). Every hover tip —
// rails, fields, panels, shortcut tooltips — reads its delays from here, so
// tips share one feel and don't fight each other. Tune them in the running
// app, not in tests.

// Rails and toolbars: shortcut tooltips inside a FloatingDelayGroup.
export const TOOLTIP_OPEN_DELAY   = 2000; // ms — open delay
export const TOOLTIP_CLOSE_DELAY  = 200;  // ms — close delay (also Tooltip's default)
export const TOOLTIP_STAGE2_DELAY = 1200; // ms — further dwell before description appears
export const TOOLTIP_WARMUP_MS    = 300;  // ms — warm-up window for FloatingDelayGroup

// Content tips on fields and panels: Tooltip's default open delay.
export const TOOLTIP_CONTENT_DELAY = 500; // ms
// A "?" help icon: the pointer has already aimed at help, so answer quickly.
export const TOOLTIP_HINT_DELAY    = 120; // ms
// Status glyphs (save state, fluid badge): the glyph alone is ambiguous and
// the tip is its meaning, so it opens at once.
export const TOOLTIP_INSTANT_DELAY = 0;   // ms
