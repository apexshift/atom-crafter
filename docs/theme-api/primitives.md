# Primitives tokens

| Token | Default value | Semantic reference | Description |
| ----- | ------------- | ------------------ | ----------- |
| `--dropdown-trigger-bg` | `var(--surface-control)` | `var(--surface-control)` | Trigger button background. |
| `--dropdown-trigger-bg-hover` | `var(--color-bg-hover)` | `var(--color-bg-hover)` | Trigger button background on hover. |
| `--dropdown-trigger-border-focus` | `var(--color-border-focus)` | `var(--color-border-focus)` | Trigger button border color on focus. |
| `--dropdown-option-color` | `var(--color-text-primary)` | `var(--color-text-primary)` | Default option text color. |
| `--dropdown-option-bg-hover` | `var(--color-selection-bg)` | `var(--color-selection-bg)` | Option row background on hover. |
| `--popup-surface-bg` | `var(--color-bg-surface-overlay)` | `var(--color-bg-surface-overlay)` | Popup panel background. |
| `--popup-surface-border-color` | `var(--color-border-strong)` | `var(--color-border-strong)` | Popup panel border color. |
| `--popup-surface-border-width` | `1px` | `` | Popup panel border width. |
| `--popup-surface-radius` | `var(--radius-sm)` | `var(--radius-sm)` | Popup panel corner radius. |
| `--popup-surface-padding` | `var(--space-2)` | `var(--space-2)` | Popup panel inner padding. |
| `--popup-surface-z` | `400` | `` | Popup panel stacking order. |
| `--modal-bg` | `var(--color-bg-surface-overlay)` | `var(--color-bg-surface-overlay)` | Modal dialog surface background. |
| `--modal-border` | `var(--color-border-strong)` | `var(--color-border-strong)` | Modal dialog border color. |
| `--confirm-danger-bg` | `var(--color-danger)` | `var(--color-danger)` | Destructive confirm button background. |
| `--code-tooltip-bg` | `var(--color-bg-surface-overlay)` | `var(--color-bg-surface-overlay)` | Autocomplete and hover tooltip background. |
| `--code-search-match-bg` | `color-mix(in srgb, var(--color-selection-bg) 22%, transparent)` | `var(--color-selection-bg)` | Search match highlight background (every hit) — selection colour at 22% opacity. |
| `--code-search-selected-outline` | `var(--color-warning)` | `var(--color-warning)` | Active search match outline color. |
| `--more-menu-bg` | `var(--color-bg-surface-overlay)` | `var(--color-bg-surface-overlay)` | Menu popup surface background. |
| `--more-menu-item-bg-danger` | `var(--color-danger-bg)` | `var(--color-danger-bg)` | Danger item hover background. |
| `--more-menu-item-color-danger` | `var(--color-danger)` | `var(--color-danger)` | Danger item hover text color. |
| `--button-size` | `var(--size-control-md)` | `var(--size-control-md)` | Button height; icon-only buttons are this wide too. |
| `--button-radius` | `var(--radius-sm)` | `var(--radius-sm)` | Button corner radius. |
| `--button-bg` | `transparent` | `` | Button background at rest. |
| `--button-color` | `var(--color-text-secondary)` | `var(--color-text-secondary)` | Button glyph and text color at rest. |
| `--button-bg-hover` | `var(--color-bg-hover)` | `var(--color-bg-hover)` | Button background on hover. |
| `--button-bg-active` | `color-mix(in srgb, var(--color-info) 14%, transparent)` | `var(--color-info)` | Button background when toggled on. |
| `--button-color-active` | `var(--color-info)` | `var(--color-info)` | Button glyph and text color when toggled on. |
| `--button-bg-danger` | `var(--color-danger-bg)` | `var(--color-danger-bg)` | Danger button hover background. |
| `--button-color-danger` | `var(--color-danger)` | `var(--color-danger)` | Danger button hover color. |
| `--button-icon-size` | `var(--size-icon-sm)` | `var(--size-icon-sm)` | Button icon width and height. |
| `--button-font-family` | `inherit` | `` | Button text font family. |
| `--button-font-size` | `var(--font-size-md)` | `var(--font-size-md)` | Button text and glyph font size. |
| `--button-padding-x` | `var(--space-4)` | `var(--space-4)` | Text button horizontal padding (icon-only buttons have none). |
| `--button-gap` | `var(--space-2)` | `var(--space-2)` | Gap between a button's icon and its text. |
| `--button-opacity-disabled` | `0.4` | `` | Disabled button opacity. |
| `--button-transition` | `var(--transition-fast)` | `var(--transition-fast)` | Button background and color change duration. |
| `--tooltip-bg` | `var(--color-bg-surface-raised)` | `var(--color-bg-surface-raised)` | Tooltip bubble background. |
| `--tooltip-color` | `var(--color-text-primary)` | `var(--color-text-primary)` | Tooltip bubble text color. |
| `--tooltip-border-color` | `var(--color-border-default)` | `var(--color-border-default)` | Tooltip bubble border color. |
| `--tooltip-border-width` | `1px` | `` | Tooltip bubble border width. |
| `--tooltip-radius` | `var(--radius-sm)` | `var(--radius-sm)` | Tooltip bubble corner radius. |
| `--tooltip-shadow` | `var(--shadow-lg)` | `var(--shadow-lg)` | Tooltip bubble drop shadow. |
| `--tooltip-padding-y` | `var(--space-3)` | `var(--space-3)` | Tooltip bubble vertical padding. |
| `--tooltip-padding-x` | `var(--space-4)` | `var(--space-4)` | Tooltip bubble horizontal padding. |
| `--tooltip-max-width` | `min(300px, 88vw)` | `` | Tooltip widest width before its text wraps. |
| `--tooltip-font-family` | `var(--font-family-sans)` | `var(--font-family-sans)` | Tooltip text font family. |
| `--tooltip-font-size` | `var(--font-size-xs)` | `var(--font-size-xs)` | Tooltip text font size. |
| `--tooltip-font-weight` | `var(--font-weight-medium)` | `var(--font-weight-medium)` | Tooltip text font weight. |
| `--tooltip-line-height` | `var(--line-height-normal)` | `var(--line-height-normal)` | Tooltip text line height. |
| `--tooltip-z` | `var(--z-tooltip)` | `var(--z-tooltip)` | Tooltip stacking layer. |
| `--tooltip-transition` | `var(--transition-fast)` | `var(--transition-fast)` | Tooltip fade-in duration and easing. |
| `--tooltip-enter-offset` | `-2px` | `` | Tooltip fade-in slide distance. |
| `--fluid-badge-error-color` | `var(--color-danger)` | `var(--color-danger)` | Icon color for error-level badges. |
| `--fluid-badge-warning-color` | `var(--color-warning)` | `var(--color-warning)` | Icon color for warning-level badges. |
