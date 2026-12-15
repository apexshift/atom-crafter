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

export const CSS_LAYERS_VERSION = 1 as const
