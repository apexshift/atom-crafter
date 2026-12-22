export const ELEMENT_STYLESHEET_REL = 'src/styles/elements.css'

export function isElementStylesheetPath(path: string): boolean {
  const norm = path.replace(/\\/g, '/')
  return norm === ELEMENT_STYLESHEET_REL || norm.endsWith(`/${ELEMENT_STYLESHEET_REL}`)
}

export const CASCADE_LAYER_ORDER = 'ac.reset, ac.framework, ac.theme, ac.shared'

export const RESET_LAYER = 'ac.reset'

export const FRAMEWORK_LAYER = 'ac.framework'

export const THEME_LAYER = 'ac.theme'

export const SHARED_LAYER = 'ac.shared'

export const CASCADE_LAYERS = [RESET_LAYER, FRAMEWORK_LAYER, THEME_LAYER, SHARED_LAYER] as const

export type LooseLayer = 'shared' | 'framework'

export const CSS_LAYERS_VERSION = 1 as const

export const CSS_LAYERS_DECLINED = 'declined' as const

export type CssLayersMarker = typeof CSS_LAYERS_VERSION | typeof CSS_LAYERS_DECLINED

export const THIRD_PARTY_WRAPPER_REL = 'src/styles/ac-third-party.css'

export function cssLayersOf(meta: unknown): CssLayersMarker | null {
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) return null
  const value = Reflect.get(meta, 'cssLayers')
  if (value === CSS_LAYERS_VERSION || value === CSS_LAYERS_DECLINED) return value
  return null
}
