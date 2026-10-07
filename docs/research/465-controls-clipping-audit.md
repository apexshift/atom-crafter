# Style-Panel Controls Clipping Audit — 218px Width

**Issue:** [#465](https://github.com/apexshift/atom-crafter/issues/465)

## Context

Panel layout: `.panel__main { flex: 0 0 218px }` with `padding: 8px` on each side leaves **~202px usable width**. The scroll container (`.panel__body__view-root`) already has `overflow: auto`, so vertical scrolling is not an issue. This audit covers only horizontal clipping and cramping.

The main layout primitives inside sections are:

- **`embed-editor_size-row`** — 2-column grid: `var(--embed-editor_size-label-w, 64px)` + `minmax(0, 1fr)` — so control area ≈ 202 − 64 − 8 (gap) = **130px**.
- **`embed-editor_size-grid`** — 4-column grid: `64px 1fr 64px 1fr` — so each input ≈ (202 − 128 − 24) / 2 = **~25px**.
- All CSS files: `src/style-panel/embed-editor.css`, `src/ui/SegmentedControl.css`.

---

## Critical issues

### 1. Size section — `embed-editor_size-grid` 4-column layout

**File:** `embed-editor.css` lines 642–648  
**Symptom:** Critically cramped — each text input gets ~25px of width.

The 6 dimension inputs (Width / Height / Min-W / Min-H / Max-W / Max-H) are laid out in a `repeat(2, 64px minmax(0,1fr))` 4-column grid. At 202px usable width: `202 − (2 × 64px) − (3 × 8px gap) = ~50px` left for the two `minmax(0,1fr)` input columns, i.e. **~25px each**. The inputs are technically shrinkable to 0 but become illegible and essentially unusable. This is the most severe layout issue in the panel.

```css
/* embed-editor.css:642 */
.embed-editor_size-grid {
  grid-template-columns: var(--embed-editor_size-label-w) minmax(0, 1fr)
                         var(--embed-editor_size-label-w) minmax(0, 1fr);
}
```

**Impact:** SizeSection.tsx — W/H/Min-W/Min-H/Max-W/Max-H inputs.

---

### 2. Position section — 9-button inset preset row

**File:** `embed-editor.css` lines 2233–2241  
**Symptom:** Critically cramped — each preset button gets ~14px.

The inset presets (9 directional buttons) are in `grid-template-columns: repeat(9, 1fr)` with a `margin-left: calc(var(--embed-editor_size-label-w) + var(--space-3))`. At 202px, the indented area is `202 − 64 − 8 = 130px`, giving **~14px per button**. These are clickable icon buttons — the SVG icons alone are 16px.

```css
/* embed-editor.css:2233 */
.embed-editor_inset-presets {
  grid-template-columns: repeat(9, 1fr);
  margin-left: calc(var(--embed-editor_size-label-w) + var(--space-3));
}
```

**Impact:** PositionSection.tsx — the 9-cell inset preset grid row.

---

### 3. FlexChild section — 6-option segmented controls in size-rows

**File:** `embed-editor.css` (size-row layout), `SegmentedControl.css` line 11  
**Symptom:** Very cramped — each segment gets ~19px, text labels clip.

The Align Self (6 options) and Justify Self (6 options) controls use `SegmentedControl` inside a standard `embed-editor_size-row` (control area = 130px). Each segmented control also has a trailing chevron arrow (12px, `flex: 0 0 auto`). Available to 6 buttons: `130 − 12 − 5 gaps ≈ 113px / 6 ≈ ~19px per button`. Icon buttons survive; any label text clips.

Note: `.u-segmented { flex-shrink: 0 }` (SegmentedControl.css:11) means the container itself will not shrink below its content. This interacts with the grid's `minmax(0,1fr)` control cell — in practice the minmax wins and squeezes the buttons, but the flex-shrink declaration is misleading and may cause issues in some edge cases.

**Impact:** FlexChildSection.tsx — ALIGN_SELF_OPTIONS (6), JUSTIFY_SELF_OPTIONS (6).

---

### 4. Layout section — align preview box consumes 68px of a 130px control area

**File:** `embed-editor.css` lines 2006–2015  
**Symptom:** Cramped — the two axis dropdowns share only ~54px.

The `embed-editor_align` row contains a hard-coded 68px `embed-editor_align-box` preview widget followed by the flex/grid axis dropdown controls. With 130px of control area: `130 − 68 − 8 gap = ~54px` for the axis controls. Each dropdown (`u-select`) has its own internal `min-width`; with two axis selects sharing 54px, they become very tight.

```css
/* embed-editor.css:2009 */
.embed-editor_align-box { width: 68px; ... overflow: hidden; }
```

**Impact:** LayoutSection.tsx — the Align row.

---

### 5. Typography section — `type-segs` row with `flex-wrap: nowrap`

**File:** `embed-editor.css` lines 3335–3346  
**Symptom:** Potential overflow — three segmented cells in a `flex-wrap: nowrap` row.

The Italicize / Capitalize / Direction row uses `justify-content: space-between; flex-wrap: nowrap`. The Transform options have 4 segments (None/ALL CAPS/Capitalize/lowercase) + chevron. Each `.embed-editor_type-cell .u-segmented-button` is `width: var(--size-control-md)` (likely 28px) and `flex: 0 0 auto`, so the 4-button Transform bar alone is ~4 × 28 + 12 (arrow) + internal gap = ~130px. With three cells across 202px sharing `space-between` gaps, the total could be tight. In custom mode the cell tries to take `9rem` (144px), which is explicitly capped via `max-width: 100%` and `flex: 0 1 auto`, so it shrinks — but the `nowrap` constraint means all three cells still need to fit on one line.

```css
/* embed-editor.css:3335 */
.embed-editor_type-triple.embed-editor_type-segs {
  flex-wrap: nowrap;
  justify-content: space-between;
}
/* embed-editor.css:3346 */
.embed-editor_type-segs .embed-editor_type-cell { flex: 0 1 auto; min-width: 0; }
```

**Impact:** TypographySection.tsx — Italicize / Capitalize / Direction three-up row.

---

### 6. Typography section — `size-grid` used for font-size + line-height

**File:** `embed-editor.css` lines 642–648 (same rule as issue 1)  
**Symptom:** Same 4-column cramping as Size section.

TypographySection uses `<div className="embed-editor_size-grid">` for the Font Size / Line Height pair (2 fields × 2 columns = 4 columns total). Same issue as #1: each input gets ~25px.

**Impact:** TypographySection.tsx — Size / Height row (`embed-editor_size-grid`).

---

### 7. Effects section — `embed-editor_stroke-pair` 92px hard-coded column

**File:** `embed-editor.css` line 3874  
**Symptom:** Tight — the Width input is pinned to 92px in a 130px control area, leaving only 38px for the Color field.

The stroke row (`StrokeRow` in TypographySection, `StrokeRow` in EffectsSection) uses `embed-editor_stroke-pair { grid-template-columns: 92px minmax(0,1fr) }`. At 202px width with a 64px label + 8px gap = 130px control area, the 92px first column leaves only `130 − 92 − var(--space-3) ≈ 30–38px` for the Color field. The color field contains both a swatch and a text input — the input is clipped to near-nothing.

```css
/* embed-editor.css:3874 */
.embed-editor_stroke-pair {
  grid-template-columns: 92px minmax(0, 1fr);
}
```

**Impact:** TypographySection.tsx `StrokeRow`, EffectsSection.tsx `StrokeRow`.

---

## Moderate issues

### 8. Size section — aspect-ratio custom pair indented by 72px

**File:** `embed-editor.css` (size-row variant for ratio)  
**Symptom:** Tight — W:H fields share ~130px further indented.

The ratio pair in `SizeSection` uses `embed-editor_ratio-custom` rendered after a 64px label. The W and H inputs plus a colon separator inside `embed-editor_size-row` are tight at 130px control width but the fields are `minmax(0, 1fr)` so they shrink gracefully rather than clipping.

---

### 9. Effects / Typography — gradient radial position grid (66px)

**File:** `embed-editor.css` lines 985–994 (`.embed-editor_grad-grid { width: 66px }`)  
**Symptom:** Visual only — the 66px preset grid is fixed but sits inside the layer editor modal (portaled to `<body>`), not inline in the panel. Not a horizontal-clipping issue for panel layout.

---

### 10. Segmented dropdown menus — `min-width: 172px`

**File:** `SegmentedControl.css` line 123  
**Symptom:** Overlapping overflow — dropdown menus from segmented controls have `min-width: 172px`. Since these are `position: absolute`, they visually overflow the panel but do not affect layout. Menus that open near the right edge may be partially obscured by the viewport/app chrome.

---

### 11. Direction menu popup — `min-width: 232px`

**File:** `embed-editor.css` line 2399  
**Symptom:** Visual overflow only — `position: absolute; min-width: 232px` — wider than the full 218px panel. Same as above: absolute, does not push layout, but visually overflows. The right anchor should keep it fully visible in most cases.

---

## Sections with no significant layout issues

| Section | Notes |
|---|---|
| **Spacing** | `embed-editor_spacing-margin` uses `aspect-ratio: 224/112; width: 100%` — fully responsive. |
| **Borders** | Label column narrowed to 42px (`--embed-editor_size-label-w: 42px`), giving ~152px to controls. `embed-editor_radius-grid` is a 2-column grid indented by ~50px — each cell gets ~65px, fine. |
| **Backgrounds** (inline panel) | Color + Clipping rows are standard size-rows. Layer list rows are flex with `min-width: 0`, fine. Layer editor opens in a `position: fixed` portal, not inline. |
| **Breakpoint / query selector** | `embed-editor_context-select { flex: 1 1 auto; min-width: 0 }` — flexible. `embed-editor_switchers { flex-wrap: wrap }` — wraps at narrow widths. |
| **Selector picker chips** | `embed-editor_selector-chips { flex-wrap: wrap }` — chips wrap. Selector add input is full-width. |
| **Write-target dropdown** | `embed-editor_source-link { margin-left: auto; min-width: 0 }` and `embed-editor_source-label { max-width: 120px }` — clips long source names gracefully. |

---

## Summary table

| # | Section | Element | Symptom | Root cause | File:line |
|---|---|---|---|---|---|
| 1 | **Size** | W/H/Min-W/Min-H/Max-W/Max-H inputs | ~25px per input (critically cramped) | `grid-template-columns: 64px 1fr 64px 1fr` | embed-editor.css:642 |
| 2 | **Position** | Inset preset buttons (9-up row) | ~14px per button (critically cramped) | `repeat(9, 1fr)` indented 72px | embed-editor.css:2233 |
| 3 | **FlexChild** | Align Self / Justify Self (6-option segmented) | ~19px per segment | 6 × `var(--size-control-md)` + arrow in 130px | SegmentedControl.css:11 + size-row |
| 4 | **Layout** | Flex/grid axis dropdowns in Align row | ~54px for 2 selects | `width: 68px` align preview box | embed-editor.css:2009 |
| 5 | **Typography** | Italicize / Capitalize / Direction three-up | Can overflow on narrow if custom mode | `flex-wrap: nowrap` | embed-editor.css:3335 |
| 6 | **Typography** | Font-size / Line-height inputs | ~25px per input | Same `embed-editor_size-grid` 4-col rule | embed-editor.css:642 |
| 7 | **Effects/Typography** | Stroke Width + Color pair | Color field ~30px | `grid-template-columns: 92px minmax(0,1fr)` | embed-editor.css:3874 |
| 8 | Dropdowns | Segmented menu popups | Visual overflow (not layout) | `min-width: 172px` absolute menu | SegmentedControl.css:123 |
| 9 | **Layout** | Direction menu popup | Visual overflow (not layout) | `min-width: 232px` absolute popup | embed-editor.css:2399 |
