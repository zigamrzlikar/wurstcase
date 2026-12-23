type Sizes = Map<string, { width: number; height: number }>
const PLAIN = new Set(['position', 'measured', 'label', 'mid'])
const same = (a: object, b: object) => { const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every(k => k === 'data' || x[k] === y[k] || PLAIN.has(k) && JSON.stringify(x[k]) === JSON.stringify(y[k])) }

/** What did not change stays the same object, so only the node you drag and its lines are drawn again.
 *  A node also keeps the size it was measured at: without one it is hidden until it is measured again, and the whole canvas blinks. */
export function steady<T extends { id: string; data?: object }>(now: T[], last: Map<string, T>, sizes?: Sizes): T[] {
  const out = now.map(n => { const measured = sizes?.get(n.id), x = measured ? { ...n, measured } : n, was = last.get(n.id); return was && same(was, x) && same(was.data ?? {}, x.data ?? {}) ? was : x })
  last.clear(); for (const n of out) last.set(n.id, n)
  return out
}
