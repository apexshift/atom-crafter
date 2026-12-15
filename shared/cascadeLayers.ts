export const ELEMENT_STYLESHEET_REL = 'src/styles/elements.css'

export function isElementStylesheetPath(path: string): boolean {
  const norm = path.replace(/\\/g, '/')
  return norm === ELEMENT_STYLESHEET_REL || norm.endsWith(`/${ELEMENT_STYLESHEET_REL}`)
}

export const CASCADE_LAYER_ORDER = 'ac.reset, ac.framework, ac.theme, ac.shared'

export const SHARED_LAYER = 'ac.shared'

export const CASCADE_LAYERS = ['ac.reset', 'ac.framework', 'ac.theme', 'ac.shared'] as const
