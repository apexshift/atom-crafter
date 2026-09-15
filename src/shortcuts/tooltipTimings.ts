// Named timing constants for the shortcut tooltip (#161).
// Seeded from the rail's pre-existing 500 ms open delay — the one number in
// the app with prior art. The second-tier dwell and warm-up window are initial
// guesses; tune them in the running app, not in tests.

export const TOOLTIP_OPEN_DELAY   = 500;  // ms — open delay (matches rail's prior delay)
export const TOOLTIP_CLOSE_DELAY  = 200;  // ms — close delay
export const TOOLTIP_STAGE2_DELAY = 1200; // ms — further dwell before description appears
export const TOOLTIP_WARMUP_MS    = 300;  // ms — warm-up window for FloatingDelayGroup
