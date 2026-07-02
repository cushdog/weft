export interface FuzzyResult {
  score: number
  indices: number[]
}

/** Subsequence match with streak + word-boundary bonuses. Null = no match. */
export function fuzzyMatch(query: string, target: string): FuzzyResult | null {
  if (!query) return { score: 0, indices: [] }
  const q = query.toLowerCase()
  const t = target.toLowerCase()
  let qi = 0
  let score = 0
  let streak = 0
  let last = -2
  const indices: number[] = []
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] !== q[qi]) continue
    let bonus = 1
    if (ti === last + 1) {
      streak++
      bonus += Math.min(streak, 4)
    } else {
      streak = 0
    }
    if (ti === 0 || /[\s\-_/.:]/.test(t[ti - 1])) bonus += 3
    score += bonus
    indices.push(ti)
    last = ti
    qi++
  }
  if (qi < q.length) return null
  score -= Math.floor(Math.max(0, target.length - query.length) / 10)
  return { score, indices }
}

export function highlightSegments(text: string, indices: number[]): { text: string; hit: boolean }[] {
  if (indices.length === 0) return [{ text, hit: false }]
  const set = new Set(indices)
  const out: { text: string; hit: boolean }[] = []
  let cur = ''
  let curHit = set.has(0)
  for (let i = 0; i < text.length; i++) {
    const hit = set.has(i)
    if (hit === curHit) {
      cur += text[i]
    } else {
      if (cur) out.push({ text: cur, hit: curHit })
      cur = text[i]
      curHit = hit
    }
  }
  if (cur) out.push({ text: cur, hit: curHit })
  return out
}
