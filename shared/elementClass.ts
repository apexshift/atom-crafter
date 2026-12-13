export type ElementClass = string & { readonly __brand: 'ElementClass' }

export const ELEMENT_CLASS = /^atom-[a-z0-9]{6}$/

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

export function isElementClass(name: string): name is ElementClass {
  return ELEMENT_CLASS.test(name)
}

export function mintElementClass(taken: ReadonlySet<string>, random: () => number = Math.random): ElementClass {
  for (;;) {
    let candidate = 'atom-'
    for (let i = 0; i < 6; i += 1) candidate += ALPHABET[Math.floor(random() * ALPHABET.length)]
    if (isElementClass(candidate) && !taken.has(candidate)) return candidate
  }
}
