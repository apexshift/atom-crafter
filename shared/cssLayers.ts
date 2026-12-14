export const CSS_LAYERS = ['ac.reset', 'ac.framework', 'ac.theme', 'ac.shared'] as const

export const CSS_LAYERS_VERSION = 1

export const FRAMEWORK_LAYER: (typeof CSS_LAYERS)[number] = 'ac.framework'

export const CSS_LAYER_ORDER_LINE = `@layer ${CSS_LAYERS.join(', ')};`

export const CSS_RESET_BLOCK = '@layer ac.reset {\n  [hidden] { display: none !important; }\n}'

export type CssLayersMarker = typeof CSS_LAYERS_VERSION | 'declined'

export function parseCssLayersMarker(raw: unknown): CssLayersMarker | null {
  return raw === CSS_LAYERS_VERSION || raw === 'declined' ? raw : null
}
