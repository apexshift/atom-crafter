import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  StackedField,
  LiveInput,
  PropLabel,
  GroupLabel,
  displayOf,
  type Props,
} from "./TypographySection";
import { useStylePanelContext } from "./StylePanelContext";
import { StyleSectionRegistry } from "./StyleSectionRegistry";
import { parseFlexShorthand } from "./lib/embed-sources";
import { splitTopLevelSpaces } from "./lib/background";
import SegmentedControl, {
  type SegmentedFieldOption,
} from "../../primitives/ui/SegmentedControl";
import { useHighlight } from "./lib/computed-style";
import {
  FlexShrinkIcon,
  FlexGrowIcon,
  FlexNoneIcon,
  CloseIcon,
  MoreIcon as MoreDotsIcon,
  ChevronDownIcon,
  AlignSelfStartIcon,
  AlignSelfCenterIcon,
  AlignSelfEndIcon,
  AlignSelfStretchIcon,
  AlignSelfBaselineIcon,
} from "../../primitives/icons/index.ts";

// The Flex Child section — the controls that apply to the selected element when it
// is a child of a flex (or grid) container: its sizing (the `flex` shorthand), its
// cross-axis alignment (`align-self`), and its `order`. Sits above Layout. Like the
// other sections it is always rendered and driven by the resolved model; writes
// target the picked selector. Icons mirror the editor's own Flex Child panel.

const norm = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

function MenuItem({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitem"
      className="u-segmented-menu-item"
      onClick={onClick}
    >
      {label}
    </button>
  );
}

// ─────────────────────────── Segment definitions ───────────────────────────

// Sizing writes the `flex` shorthand — the three presets mirror the editor's own
// Flex Child sizing (Shrink if needed / Grow if possible / Don't shrink or grow).
// Used only by SizingControl (internal — not SegmentedControl options).
type FlexSeg = { value: string; icon: React.ReactNode; label: string };
const FLEX_SEGS: readonly FlexSeg[] = [
  { value: "0 1 auto", icon: <FlexShrinkIcon />, label: "Shrink if needed" },
  { value: "1 1 0%", icon: <FlexGrowIcon />, label: "Grow if possible" },
  { value: "0 0 auto", icon: <FlexNoneIcon />, label: "Don't shrink or grow" },
];

const ALIGN_SELF_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: "auto", label: <CloseIcon />, ariaLabel: "Auto", menuLabel: "Auto" },
  {
    value: "flex-start",
    label: <AlignSelfStartIcon />,
    ariaLabel: "Start",
    menuLabel: "Start",
  },
  {
    value: "center",
    label: <AlignSelfCenterIcon />,
    ariaLabel: "Center",
    menuLabel: "Center",
  },
  {
    value: "flex-end",
    label: <AlignSelfEndIcon />,
    ariaLabel: "End",
    menuLabel: "End",
  },
  {
    value: "stretch",
    label: <AlignSelfStretchIcon />,
    ariaLabel: "Stretch",
    menuLabel: "Stretch",
  },
  {
    value: "baseline",
    label: <AlignSelfBaselineIcon />,
    ariaLabel: "Baseline",
    menuLabel: "Baseline",
  },
];

// justify-self = the item's INLINE-axis self alignment (grid items). Same glyphs as
// align-self, but box-alignment keywords (start/end, not flex-start/flex-end).
const JUSTIFY_SELF_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  { value: "auto", label: <CloseIcon />, ariaLabel: "Auto", menuLabel: "Auto" },
  {
    value: "start",
    label: <AlignSelfStartIcon />,
    ariaLabel: "Start",
    menuLabel: "Start",
  },
  {
    value: "center",
    label: <AlignSelfCenterIcon />,
    ariaLabel: "Center",
    menuLabel: "Center",
  },
  {
    value: "end",
    label: <AlignSelfEndIcon />,
    ariaLabel: "End",
    menuLabel: "End",
  },
  {
    value: "stretch",
    label: <AlignSelfStretchIcon />,
    ariaLabel: "Stretch",
    menuLabel: "Stretch",
  },
  {
    value: "baseline",
    label: <AlignSelfBaselineIcon />,
    ariaLabel: "Baseline",
    menuLabel: "Baseline",
  },
];

// Order presets: a lower order floats an item ahead of its siblings, a higher order
// sinks it behind. The X writes the explicit default (`order: 0`); the label's Clear
// removes the property.
const ORDER_OPTIONS: ReadonlyArray<SegmentedFieldOption> = [
  {
    value: "0",
    label: <CloseIcon />,
    ariaLabel: "Default order",
    menuLabel: "Default order",
  },
  { value: "-1", label: "First", ariaLabel: "First", menuLabel: "First" },
  { value: "1", label: "Last", ariaLabel: "Last", menuLabel: "Last" },
];

// Canonicalize a flex-basis token so a zero in ANY unit (0 / 0px / 0%) compares equal
// — the host may normalize the basis we write (`0%`) to a different zero on read-back.
function canonBasis(basis: string): string {
  return /^0(?:px|%|r?em|vw|vh|vmin|vmax|ch|ex|cm|mm|in|pt|pc)?$/.test(basis)
    ? "0%"
    : basis;
}

// Derive the segment that reflects the current `flex` value, in the same `G S B` shape
// as the preset seg values (using the SAME shorthand parser the write path expands
// with, so a preset always round-trips to its own segment). Prefers the shorthand, then
// synthesizes from the grow/shrink/basis longhands a native write / embed stores, and
// falls back to the CSS default (0 1 auto → Shrink) when nothing is set.
function flexCurrent(read: Props["read"]): string {
  const shorthand = displayOf(read("flex"));
  let grow: string, shrink: string, basis: string;
  if (shorthand.present) {
    const parsed = parseFlexShorthand(shorthand.value);
    if (!parsed) return norm(shorthand.value); // a CSS-wide keyword etc. → custom
    grow = parsed["flex-grow"];
    shrink = parsed["flex-shrink"];
    basis = parsed["flex-basis"];
  } else {
    const g = displayOf(read("flex-grow"));
    const s = displayOf(read("flex-shrink"));
    const b = displayOf(read("flex-basis"));
    if (!g.present && !s.present && !b.present) return "0 1 auto";
    grow = g.present ? norm(g.value) : "0";
    shrink = s.present ? norm(s.value) : "1";
    basis = b.present ? norm(b.value) : "auto";
  }
  return `${grow} ${shrink} ${canonBasis(basis)}`;
}

// The property the Sizing label represents (for its blue/orange state, provenance and
// clear). Native writes store the longhands, not `flex`, so prefer whichever is set —
// a selected one first (blue), then any present, falling back to `flex`.
const FLEX_PROPS = ["flex", "flex-grow", "flex-shrink", "flex-basis"] as const;
function flexLabelProp(read: Props["read"]): string {
  return (
    FLEX_PROPS.find((p) => read(p)?.source === "selected") ??
    FLEX_PROPS.find((p) => read(p) != null) ??
    "flex"
  );
}

function alignSelfCurrent(read: Props["read"]): string {
  const d = displayOf(read("align-self"));
  if (!d.present) return "auto";
  const v = norm(d.value);
  if (v === "start" || v === "self-start") return "flex-start";
  if (v === "end" || v === "self-end") return "flex-end";
  return v || "auto";
}

function justifySelfCurrent(read: Props["read"]): string {
  const d = displayOf(read("justify-self"));
  if (!d.present) return "auto";
  const v = norm(d.value);
  if (v === "flex-start" || v === "self-start" || v === "left") return "start";
  if (v === "flex-end" || v === "self-end" || v === "right") return "end";
  return v || "auto";
}

function orderCurrent(read: Props["read"]): string {
  const d = displayOf(read("order"));
  return d.present ? norm(d.value) : "0";
}

// ─────────────────────────── Sizing (flex) ───────────────────────────

// The Sizing control: the three flex presets, a "…" that seeds `1 0 auto` and reveals
// the Grow / Shrink / Basis longhand inputs below (the editor's "Customize grow and shrink
// behavior"), and a dropdown arrow to switch the whole `flex` to a single custom value
// (`unset`, `var(…)`) that can't be split into longhands.
const FLEX_SEG_VALUES = new Set(FLEX_SEGS.map((s) => s.value));

function SizingControl(props: Props) {
  const {
    read,
    busy,
    setProp,
    clearProp,
    liveSetProp,
    onProvenance,
    onSelectSelector,
  } = props;
  const current = flexCurrent(read);
  const isPreset = FLEX_SEG_VALUES.has(current);
  // Decomposable values resolve to a `G S B` triple; a single leftover token is a whole
  // custom value (unset / var() / a keyword) that belongs in the single input.
  const isTriple = splitTopLevelSpaces(current).length === 3;
  const [panelOpen, setPanelOpen] = useState(false);
  const [singleCustom, setSingleCustom] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const [indicator, setIndicator] = useState<{
    x: number;
    width: number;
  } | null>(null);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target instanceof Node ? event.target : null;
      if (!rootRef.current?.contains(target)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey); // widget-local: Escape closes the flex sizing menu.
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const showSingle = singleCustom || (!isPreset && !isTriple);
  const showPanel = !showSingle && panelOpen;
  const customTriple = !isPreset && isTriple;
  const clearFlex = () =>
    clearProp(["flex", "flex-grow", "flex-shrink", "flex-basis"]);
  const flexProp = flexLabelProp(read);

  // 0–2: preset buttons; 3: "..." button; -1: no selection (custom single-value mode)
  const selectedIndex = showSingle
    ? -1
    : showPanel || customTriple
      ? 3
      : FLEX_SEGS.findIndex((s) => s.value === current);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const button =
      selectedIndex >= 0 ? buttonsRef.current[selectedIndex] : null;
    if (!root || !button) {
      setIndicator(null);
      return;
    }
    const measure = () =>
      setIndicator({ x: button.offsetLeft, width: button.offsetWidth });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(button);
    return () => observer.disconnect();
  }, [selectedIndex]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setAnimated(true));
    return () => window.cancelAnimationFrame(id);
  }, []);

  const pickPreset = (value: string) => {
    setMenuOpen(false);
    setSingleCustom(false);
    setPanelOpen(false);
    setProp("flex", value, false);
  };
  const togglePanel = () => {
    // Opening from a preset seeds a sensible custom starting point (grow 1 / shrink 0 / auto).
    if (!panelOpen && isPreset) setProp("flex", "1 0 auto", false);
    setPanelOpen((value) => !value);
  };

  return (
    <>
      <div className="embed-editor_size-row">
        <PropLabel
          label="Sizing"
          prop={flexProp}
          d={displayOf(read(flexProp))}
          contributors={read(flexProp)?.contributors ?? []}
          busy={busy}
          onClear={clearFlex}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <div
          ref={rootRef}
          className={`u-segmented${showSingle ? " is-custom" : ""}`}
          role="group"
          aria-label="Flex sizing"
        >
          <span
            className={`u-segmented-indicator${animated ? " is-animated" : ""}`}
            aria-hidden="true"
            style={
              indicator
                ? {
                    transform: `translateX(${indicator.x}px)`,
                    width: `${indicator.width}px`,
                  }
                : { opacity: 0 }
            }
          />
          {showSingle ? (
            <LiveInput
              value={current}
              busy={busy}
              placeholder="unset, var(…)"
              ariaLabel="Flex sizing"
              className="embed-editor_value-input u-segmented-input"
              prop="flex"
              onCommit={(value, important) => setProp("flex", value, important)}
              onLiveCommit={(value, important) =>
                liveSetProp("flex", value, important)
              }
              onClear={() => {
                setSingleCustom(false);
                clearFlex();
              }}
            />
          ) : (
            <>
              {FLEX_SEGS.map((seg, index) => (
                <button
                  key={seg.value}
                  ref={(el) => {
                    buttonsRef.current[index] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={current === seg.value}
                  className={`u-segmented-button${current === seg.value ? " is-selected" : ""}`}
                  disabled={busy}
                  aria-label={seg.label}
                  title={seg.label}
                  onClick={() => pickPreset(seg.value)}
                >
                  {seg.icon}
                </button>
              ))}
              <button
                ref={(el) => {
                  buttonsRef.current[3] = el;
                }}
                type="button"
                className={`u-segmented-button${showPanel || customTriple ? " is-selected" : ""}`}
                disabled={busy}
                aria-pressed={showPanel || customTriple}
                aria-label="Customize grow and shrink behavior"
                title="Customize grow and shrink behavior"
                onClick={togglePanel}
              >
                <MoreDotsIcon />
              </button>
            </>
          )}
          <button
            type="button"
            className="u-segmented-arrow"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="More flex sizing options"
            disabled={busy}
            onClick={() => setMenuOpen((value) => !value)}
          >
            <ChevronDownIcon />
          </button>
          {menuOpen ? (
            <div className="u-segmented-menu" role="menu">
              {showSingle ? (
                FLEX_SEGS.map((seg) => (
                  <MenuItem
                    key={seg.value}
                    label={seg.label}
                    onClick={() => pickPreset(seg.value)}
                  />
                ))
              ) : (
                <MenuItem
                  label="Custom"
                  onClick={() => {
                    setMenuOpen(false);
                    setPanelOpen(false);
                    setSingleCustom(true);
                  }}
                />
              )}
            </div>
          ) : null}
        </div>
      </div>
      {showPanel ? (
        <div className="embed-editor_type-triple embed-editor_flex-custom">
          <StackedField
            prop="flex-grow"
            label="Grow"
            placeholder="0"
            {...props}
          />
          <StackedField
            prop="flex-shrink"
            label="Shrink"
            placeholder="1"
            {...props}
          />
          <StackedField
            prop="flex-basis"
            label="Basis"
            placeholder="auto"
            {...props}
          />
        </div>
      ) : null}
    </>
  );
}

// ─────────────────────────── Grid-item position ───────────────────────────

const rawOf = (d: ReturnType<typeof displayOf>) =>
  d.present ? (d.important ? `${d.value} !important` : d.value) : "";

// Split a `grid-column` / `grid-row` shorthand into its start / end line values
// (`auto / span 2` → ['auto', 'span 2']); a lone value is the start (end blank).
function splitSlash(value: string): [string, string] {
  const i = value.indexOf("/");
  return i < 0
    ? [value.trim(), ""]
    : [value.slice(0, i).trim(), value.slice(i + 1).trim()];
}

// Build the grid-column / grid-row shorthand from a start & end line ('' when both auto).
// `auto / span 2`, or just `2` when the end is auto. the editor's grid-child placement reads
// this shorthand — the *-start / *-end longhands land in Custom properties instead.
function buildLine(start: string, end: string): string {
  const s = start.trim() || "auto";
  const e = end.trim() || "auto";
  if (s === "auto" && e === "auto") return "";
  return e === "auto" ? s : `${s} / ${e}`;
}

// One axis (Column or Row): its Start / End line fields. Reads the explicit longhands,
// falling back to the axis shorthand split across the two fields. Editing while the
// value comes from the shorthand expands it to longhands (dropping the shorthand) so
// they never conflict. The Start / End labels carry the blue/orange/clear state; the
// axis name (Column / Row) is a plain caption on the left.
function AxisRow({
  axis,
  label,
  props: sp,
}: {
  axis: "column" | "row";
  label: string;
  props: Props;
}) {
  const {
    read,
    busy,
    setProp,
    clearProp,
    liveSetProp,
    onProvenance,
    onSelectSelector,
  } = sp;
  const startProp = `grid-${axis}-start`;
  const endProp = `grid-${axis}-end`;
  const shortProp = `grid-${axis}`;
  const siblingProp = axis === "column" ? "grid-row" : "grid-column";
  const startD = displayOf(read(startProp));
  const endD = displayOf(read(endProp));
  const shortD = displayOf(read(shortProp));
  const [shStart, shEnd] = shortD.present ? splitSlash(shortD.value) : ["", ""];
  // Prefer the shorthand (what we write); fall back to any legacy *-start / *-end longhands.
  const startVal = shortD.present
    ? shStart
    : startD.present
      ? rawOf(startD)
      : "";
  const endVal = shortD.present ? shEnd : endD.present ? rawOf(endD) : "";

  // Clear THIS axis's placement. the control keeps grid-column & grid-row together as one grid
  // placement, so clearing one also drops the other in the native panel — re-assert the
  // sibling axis afterwards so only this axis is cleared.
  const clearAxis = () => {
    clearProp([shortProp, startProp, endProp]);
    const sib = displayOf(read(siblingProp));
    if (sib.present && sib.value.trim())
      setProp(siblingProp, sib.value.trim(), sib.important);
  };

  // Write the grid-column / grid-row SHORTHAND, combining this edit with the other axis end.
  // the editor's grid-child placement reads the shorthand; the *-start / *-end longhands park in
  // Custom properties instead. Live updates as you type (the shorthand replaces itself cleanly).
  const commit = (
    which: "start" | "end",
    value: string,
    important: boolean,
    live: boolean,
  ) => {
    const start = (which === "start" ? value : startVal).trim();
    const end = (which === "end" ? value : endVal).trim();
    const line = buildLine(start, end);
    if (live) {
      if (line) liveSetProp(shortProp, line, important);
      return;
    }
    if (!line) {
      clearAxis();
      return;
    }
    setProp(shortProp, line, important);
    // Drop any legacy longhands so they can't shadow the shorthand we just wrote.
    if (startD.present || endD.present) clearProp([startProp, endProp]);
  };

  // The blue, clearable label is the AXIS (Column / Row) — we write the axis shorthand, so
  // Start / End are just plain captions under their inputs.
  const cell = (which: "start" | "end", caption: string, value: string) => (
    <div className="embed-editor_line-cell">
      <LiveInput
        value={value}
        busy={busy}
        placeholder={which === "end" ? "span 1" : "auto"}
        ariaLabel={`${label} ${caption}`}
        className="u-input embed-editor_size-input"
        onCommit={(v, imp) => commit(which, v, imp, false)}
        onLiveCommit={(v, imp) => commit(which, v, imp, true)}
        onClear={() => commit(which, "", false, false)}
      />
      <span className="embed-editor_line-caption">{caption}</span>
    </div>
  );

  return (
    <div className="embed-editor_size-row embed-editor_line-row">
      <GroupLabel
        label={label}
        props={[shortProp, startProp, endProp]}
        read={read}
        busy={busy}
        onClear={clearAxis}
        onProvenance={onProvenance}
        onSelectSelector={onSelectSelector}
      />
      <div className="embed-editor_line-cells">
        {cell("start", "Start", startVal)}
        {cell("end", "End", endVal)}
      </div>
    </div>
  );
}

// Grid-item Position: the Column / Row line placement (start / end each), which read
// the longhands or split the axis shorthand.
function PositionControl(props: Props) {
  return (
    <>
      <AxisRow axis="column" label="Column" props={props} />
      <AxisRow axis="row" label="Row" props={props} />
    </>
  );
}

// ─────────────────────────── Section ───────────────────────────

export default function FlexChildSection() {
  const props: Props = useStylePanelContext();
  const {
    read,
    busy,
    setProp,
    clearProp,
    liveSetProp,
    onProvenance,
    onSelectSelector,
  } = props;
  const alignValue = alignSelfCurrent(read);
  const justifyValue = justifySelfCurrent(read);
  const orderValue = orderCurrent(read);
  const alignResolved = useHighlight(alignValue.trim().toLowerCase(), "align-self", ALIGN_SELF_OPTIONS.map((option) => option.value), "auto");
  const justifyResolved = useHighlight(justifyValue.trim().toLowerCase(), "justify-self", JUSTIFY_SELF_OPTIONS.map((option) => option.value), "auto");
  const orderResolved = useHighlight(orderValue.trim().toLowerCase(), "order", ORDER_OPTIONS.map((option) => option.value), "0");
  return (
    <>
      <SizingControl {...props} />
      <PositionControl {...props} />

      <div className="embed-editor_size-row">
        <PropLabel
          label="Align"
          prop="align-self"
          d={displayOf(read("align-self"))}
          contributors={read("align-self")?.contributors ?? []}
          busy={busy}
          onClear={() => clearProp("align-self")}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <SegmentedControl
          variant="field"
          options={ALIGN_SELF_OPTIONS}
          value={alignValue}
          resolvedValue={alignResolved}
          important={displayOf(read("align-self")).important}
          prop="align-self"
          fallback="auto"
          busy={busy}
          ariaLabel="Align self"
          onCommit={(value, important) =>
            setProp("align-self", value, important)
          }
        />
      </div>
      <div className="embed-editor_size-row">
        <PropLabel
          label="Justify"
          prop="justify-self"
          d={displayOf(read("justify-self"))}
          contributors={read("justify-self")?.contributors ?? []}
          busy={busy}
          onClear={() => clearProp("justify-self")}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <SegmentedControl
          variant="field"
          options={JUSTIFY_SELF_OPTIONS}
          value={justifyValue}
          resolvedValue={justifyResolved}
          important={displayOf(read("justify-self")).important}
          prop="justify-self"
          fallback="auto"
          busy={busy}
          ariaLabel="Justify self"
          onCommit={(value, important) =>
            setProp("justify-self", value, important)
          }
        />
      </div>
      <div className="embed-editor_size-row">
        <PropLabel
          label="Order"
          prop="order"
          d={displayOf(read("order"))}
          contributors={read("order")?.contributors ?? []}
          busy={busy}
          onClear={() => clearProp("order")}
          onProvenance={onProvenance}
          onSelectSelector={onSelectSelector}
        />
        <SegmentedControl
          variant="field"
          options={ORDER_OPTIONS}
          value={orderValue}
          resolvedValue={orderResolved}
          important={displayOf(read("order")).important}
          prop="order"
          fallback="0"
          busy={busy}
          ariaLabel="Order"
          onCommit={(value, important) => setProp("order", value, important)}
        />
      </div>
    </>
  );
}

StyleSectionRegistry.register({
  id: "flex-child",
  priority: 10,
  component: FlexChildSection,
  visibleFor: () => true,
  keyBySelector: true,
});
