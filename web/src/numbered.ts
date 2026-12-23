/** "1. Opened it. 2. Saw this." as separate steps. Text without numbers that count up stays whole. */
export function numbered(text: string): string[] {
  let rest = text.trim()
  if (!/^1[.)]\s/.test(rest)) return []
  const steps: string[] = []; rest = rest.slice(2).trim()
  for (let n = 2; ; n++) {
    const next = new RegExp(`\\s${n}[.)]\\s+`).exec(rest)
    if (!next) break
    steps.push(rest.slice(0, next.index).trim()); rest = rest.slice(next.index + next[0].length)
  }
  return [...steps, rest.trim()].filter(Boolean)
}
