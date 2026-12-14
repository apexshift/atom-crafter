import postcss, { type AtRule, type Root } from 'postcss'

export function globalStyle(layout: string): Root {
  const css = /<style\b[^>]*\bis:global\b[^>]*>([\s\S]*?)<\/style>/i.exec(layout)?.[1]
  if (css === undefined) throw new Error('the layout has no <style is:global> block')
  return postcss.parse(css)
}

export function layerBlock(style: Root, name: string): AtRule | undefined {
  return style.nodes.find((node): node is AtRule => node.type === 'atrule' && node.name === 'layer' && node.params === name && !!node.nodes)
}
