export type ElementClass = string & { readonly __brand: 'ElementClass' }

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const N = ALPHABET.length
const PREFIX = 'ace-'
const BODY = 6
const PAYLOAD = 8

function luhn36(input: string): string {
  let sum = 0
  let factor = 2
  for (let i = input.length - 1; i >= 0; i -= 1) {
    const code = ALPHABET.indexOf(input.charAt(i))
    let addend = factor * code
    addend = Math.floor(addend / N) + (addend % N)
    sum += addend
    factor = factor === 2 ? 1 : 2
  }
  return ALPHABET.charAt((N - (sum % N)) % N)
}

function hasDigit(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i)
    if (ch >= '0' && ch <= '9') return true
  }
  return false
}

function hasBlindPair(body: string): boolean {
  for (let i = 0; i < body.length - 1; i += 1) {
    const left = ALPHABET.indexOf(body.charAt(i))
    const right = ALPHABET.indexOf(body.charAt(i + 1))
    if ((left === 0 && right === N - 1) || (left === N - 1 && right === 0)) return true
  }
  return false
}

export function isElementClass(name: string): name is ElementClass {
  if (name.length !== PREFIX.length + PAYLOAD || !name.startsWith(PREFIX)) return false
  const payload = name.slice(PREFIX.length)
  for (let i = 0; i < payload.length; i += 1) {
    if (ALPHABET.indexOf(payload.charAt(i)) < 0) return false
  }
  if (!hasDigit(payload)) return false
  const body = payload.slice(0, BODY)
  if (hasBlindPair(payload.slice(0, BODY + 1))) return false
  const c1 = luhn36(body)
  const c2 = luhn36(`${[...body].reverse().join('')}${c1}`)
  return payload.slice(BODY) === `${c1}${c2}`
}

export function mintElementClass(taken: ReadonlySet<string>, random: () => number = Math.random): ElementClass {
  for (;;) {
    let body = ''
    for (let i = 0; i < BODY; i += 1) body += ALPHABET.charAt(Math.floor(random() * N))
    const c1 = luhn36(body)
    const c2 = luhn36(`${[...body].reverse().join('')}${c1}`)
    const name = `${PREFIX}${body}${c1}${c2}`
    if (isElementClass(name) && !taken.has(name)) return name
  }
}
