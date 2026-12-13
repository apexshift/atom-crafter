export type ClassNameProblem = 'invalid' | 'taken' | 'unchanged'

export type ClassSite = { file: string; line: number; excerpt: string }

export type BlockedReason = 'script-string' | 'class-expression' | 'external-stylesheet'

export type BlockedSite = ClassSite & { reason: BlockedReason }

export type ClassRenamePreview = { rewrites: ClassSite[]; blocked: BlockedSite[] }

const IDENTIFIER = /^-?[_a-zA-Z][\w-]*$/

export function isClassIdentifier(name: string): boolean {
  return IDENTIFIER.test(name)
}

export function classNameProblem(name: string, from: string, taken: ReadonlySet<string>): ClassNameProblem | null {
  if (name === from) return 'unchanged'
  if (!isClassIdentifier(name)) return 'invalid'
  if (taken.has(name)) return 'taken'
  return null
}

export function classNameMessage(problem: ClassNameProblem, name: string): string {
  if (problem === 'invalid') {
    return 'A class name starts with a letter or an underscore, after at most one hyphen, and holds only letters, digits, hyphens and underscores.'
  }
  if (problem === 'taken') return `.${name} is already used in this project's stylesheets or markup.`
  return `.${name} is the current name.`
}

export const BLOCKED_REASON_TEXT: Record<BlockedReason, string> = {
  'script-string': 'a string in a script',
  'class-expression': 'a class built by an expression',
  'external-stylesheet': 'a stylesheet outside the project',
}
