export const CSS_LAYERS = ['ac.reset', 'ac.framework', 'ac.theme', 'ac.shared'] as const

export const CSS_LAYER_ORDER_LINE = `@layer ${CSS_LAYERS.join(', ')};`
