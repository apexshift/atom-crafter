export type ElementClass = string & { readonly __brand: 'ElementClass' }

const PREFIX = 'ace-'
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const BASE = ALPHABET.length
const SHAPE = /^ace-[a-z0-9]{8}$/
const DIGIT = /[0-9]/

function luhn36(chars: string): string {
  let sum = 0
  let factor = 2
  for (const ch of [...chars].reverse()) {
    const addend = factor * ALPHABET.indexOf(ch)
    sum += Math.floor(addend / BASE) + (addend % BASE)
    factor = factor === 2 ? 1 : 2
  }
  return ALPHABET.charAt((BASE - (sum % BASE)) % BASE)
}

function checked(random6: string): string {
  const c1 = luhn36(random6)
  const c2 = luhn36([...random6].reverse().join('') + c1)
  return random6 + c1 + c2
}

export function isElementClass(name: string): name is ElementClass {
  if (!SHAPE.test(name)) return false
  const body = name.slice(PREFIX.length)
  return DIGIT.test(body) && checked(body.slice(0, 6)) === body
}

export function mintElementClass(taken: ReadonlySet<string>, random: () => number = Math.random): ElementClass {
  for (;;) {
    let random6 = ''
    for (let i = 0; i < 6; i += 1) random6 += ALPHABET.charAt(Math.floor(random() * BASE))
    const candidate = PREFIX + checked(random6)
    if (isElementClass(candidate) && !taken.has(candidate)) return candidate
  }
}

export const ELEMENT_SHEET = 'src/styles/elements.css'

export function elementSheetPath(projectPath: string): string {
  return `${projectPath.replace(/[/\\]+$/, '')}/${ELEMENT_SHEET}`
}
