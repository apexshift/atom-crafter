// Subsequence match. `btnprim` reaches `button-primary` because those letters
// sit in that order, including across the hyphen. A stylesheet-only name is
// not in this list. The selector field offers those by substring instead.

function scoreClass(query: string, name: string): number {
  let qi = 0
  let score = 0
  let streak = 0
  let first = -1
  for (let i = 0; i < name.length && qi < query.length; i += 1) {
    if (name[i] !== query[qi]) {
      streak = 0
      continue
    }
    if (first < 0) first = i
    streak += 1
    score += 1 + streak
    const prev = name[i - 1]
    if (i === 0 || prev === '-' || prev === '_') score += 4
    qi += 1
  }
  if (qi < query.length) return -1
  return score - first * 0.05 - name.length * 0.02
}

/** Markup and script class names that match `query`, best first. */
export function suggestMarkupClasses(query: string, names: readonly string[]): string[] {
  const q = query.trim().toLowerCase().replace(/^\./, '')
  if (!q) return []
  const ranked: { name: string; score: number }[] = []
  for (const name of names) {
    const score = scoreClass(q, name.toLowerCase())
    if (score >= 0) ranked.push({ name, score })
  }
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return ranked.slice(0, 12).map((row) => row.name)
}
