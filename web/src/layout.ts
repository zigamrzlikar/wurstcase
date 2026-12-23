/** Places the steps of a workflow in columns and routes the lines between them, so no line runs behind a card. */
export interface Box { id: string; w: number; h: number; /** How far below its top the lines meet it. */ at: number; /** Lines stop at its sides, because it shows what is between. */ open?: boolean; /** It grew since it was put where it is, so it moves down when something is in its way. */ grown?: boolean; /** Stands right before what it leads to, however far that is. */ late?: boolean }
export interface Line { from: string; to: string; answer?: string; back?: boolean }
export interface Placed { boxes: Record<string, { x: number; y: number }>; lines: { path: string; label: { x: number; y: number }; mid: { x: number; y: number } }[]; width: number; height: number }

type Item = { id: string; rank: number; up: number; down: number; y: number; in: [Item, number][]; out: [Item, number][] }
const SPACE = 14, ROUND = 14

/** A line of right angles with rounded corners. */
export function rounded(p: [number, number][]) {
  const pts = p.filter((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) + Math.abs(q[1] - p[i - 1][1]) > 0.5)
  let d = `M${pts[0]}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], len = (m: number[], n: number[]) => Math.hypot(m[0] - n[0], m[1] - n[1])
    const r = Math.min(ROUND, len(a, b) / 2, len(b, c) / 2), to = (n: number[]) => { const l = len(b, n) || 1; return [b[0] + (n[0] - b[0]) / l * r, b[1] + (n[1] - b[1]) / l * r] }
    d += `L${to(a)}Q${b} ${to(c)}`
  }
  return `${d}L${pts.at(-1)}`
}

export function layout(boxes: Box[], lines: Line[], gap = 56): Placed {
  const box = new Map(boxes.map(b => [b.id, b])), ahead = lines.filter(l => !l.back && box.has(l.from) && box.has(l.to))
  const rank = new Map(boxes.map(b => [b.id, 0]))
  for (let n = 0, more = true; more && n < boxes.length; n++) { more = false; for (const l of ahead) if (rank.get(l.to)! <= rank.get(l.from)!) { rank.set(l.to, rank.get(l.from)! + 1); more = true } }

  for (const b of boxes) if (b.late) { const to = ahead.filter(l => l.from === b.id).map(l => rank.get(l.to)!); if (to.length) rank.set(b.id, Math.max(rank.get(b.id)!, Math.min(...to) - 1)) }

  const items = new Map<string, Item>(), cols: Item[][] = []
  const item = (id: string, r: number, up: number, down: number) => { if (!items.has(id)) { const i: Item = { id, rank: r, up, down, y: 0, in: [], out: [] }; items.set(id, i); (cols[r] ??= []).push(i) } return items.get(id)! }
  for (const b of boxes) item(b.id, rank.get(b.id)!, b.at, b.h - b.at)
  const join = (a: Item, b: Item, weight: number) => { if (!a.out.some(([x]) => x === b)) { a.out.push([b, weight]); b.in.push([a, weight]) } }
  // Lines that leave a step together share one way through the columns between.
  const routes = lines.map(l => {
    if (l.back || !box.has(l.from) || !box.has(l.to)) return null
    const a = rank.get(l.from)!, b = rank.get(l.to)!, way = [items.get(l.from)!]
    for (let r = a + 1; r < b; r++) way.push(item(`${l.from}>${l.answer ?? ''}@${r}`, r, 16, 16))
    way.push(items.get(l.to)!)
    for (let i = 1; i < way.length; i++) join(way[i - 1], way[i], way.length > 2 && i > 1 && i < way.length - 1 ? 6 : l.answer && l.answer !== 'Yes' ? 1 : 2)
    return way
  })

  const place = (col: Item[], side: 'in' | 'out') => {
    const wish = new Map(col.map(i => { const n = i[side], s = n.reduce((t, [, w]) => t + w, 0); return [i, s ? n.reduce((t, [x, w]) => t + x.y * w, 0) / s : i.y] }))
    col.sort((a, b) => wish.get(a)! - wish.get(b)!)
    // Neighbours that would overlap form a block, which sits where its members agree.
    const blocks: { items: Item[]; at: number[]; pos: number }[] = []
    for (const i of col) {
      let b = { items: [i], at: [0], pos: wish.get(i)! }
      for (let p = blocks.at(-1); p; p = blocks.at(-1)) {
        const last = p.items.at(-1)!, off = p.at.at(-1)! + last.down + SPACE + b.items[0].up
        if (p.pos + off <= b.pos) break
        blocks.pop()
        const at = [...p.at, ...b.at.map(x => x + off)], all = [...p.items, ...b.items]
        b = { items: all, at, pos: all.reduce((t, x, k) => t + wish.get(x)! - at[k], 0) / all.length }
      }
      blocks.push(b)
    }
    for (const b of blocks) b.items.forEach((i, k) => { i.y = b.pos + b.at[k] })
  }
  for (const c of cols) { let y = 0; for (const i of c) { i.y = y + i.up; y = i.y + i.down + SPACE } }
  for (let n = 0; n < 14; n++) { for (const c of cols) place(c, 'in'); for (const c of [...cols].reverse()) place(c, 'out') }
  // Tiny bends look like mistakes, so nearly level neighbours become level where there is room.
  for (const c of cols) c.forEach((i, k) => {
    const to = [...i.in].sort((a, b) => b[1] - a[1]).find(([x]) => Math.abs(x.y - i.y) < 26)?.[0].y
    if (to === undefined) return
    const over = c[k - 1], under = c[k + 1]
    if ((!over || to - i.up >= over.y + over.down + 4) && (!under || to + i.down <= under.y - under.up - 4)) i.y = to
  })

  const all = [...items.values()], top = Math.min(...all.map(i => i.y - i.up))
  for (const i of all) i.y -= top
  const left: number[] = [], wide = cols.map(c => Math.max(0, ...c.map(i => box.get(i.id)?.w ?? 0)))
  let x = 0; wide.forEach((w, r) => { left[r] = x; x += w + gap })
  const bottom = Math.max(...all.map(i => i.y + i.down)), out: Placed['boxes'] = {}
  for (const b of boxes) { const i = items.get(b.id)!; out[b.id] = { x: left[i.rank] + (wide[i.rank] - b.w) / 2, y: i.y - b.at } }

  // In each gap every step that turns gets its own upright, so two lines never look joined.
  const upright = new Map<string, number>()
  cols.forEach((c, r) => {
    const turns = c.filter(i => i.out.some(([o]) => Math.abs(o.y - i.y) > 1)), sameEnd = turns.length > 1 && turns.every(i => i.out.length === 1 && i.out[0][0] === turns[0].out[0][0])
    turns.forEach((i, k) => upright.set(i.id, left[r] + wide[r] + gap / 2 + (sameEnd ? 0 : (k - (turns.length - 1) / 2) * Math.min(12, (gap - 16) / turns.length))))
  })
  let below = 0
  return {
    boxes: out, width: x - gap, height: bottom + lines.filter(l => l.back).length * 34,
    lines: lines.map((l, n) => {
      const a = box.get(l.from), b = box.get(l.to), way = routes[n]
      if (!a || !b) return { path: '', label: { x: 0, y: 0 }, mid: { x: 0, y: 0 } }
      const p = out[a.id], q = out[b.id]
      if (l.back) {
        // Straight up or down where nothing is in the way, else through the gap beside the column.
        const y = bottom + 16 + below++ * 30, i = items.get(a.id)!, j = items.get(b.id)!, clear = (k: typeof i) => cols[k.rank].at(-1) === k
        const x1 = clear(i) ? p.x + a.w / 2 : left[i.rank] + wide[i.rank] + 12, x2 = clear(j) ? q.x + b.w / 2 : left[j.rank] - 10
        const from: [number, number][] = clear(i) ? [[x1, p.y + a.h]] : [[p.x + a.w / 2, i.y], [x1, i.y]], to: [number, number][] = clear(j) ? [[x2, q.y + b.h + 4]] : [[x2, j.y], [b.open ? q.x : q.x + b.w / 2, j.y]]
        return { path: rounded([...from, [x1, y], [x2, y], ...to]), label: { x: (x1 + x2) / 2, y }, mid: { x: x2 + 40, y } }
      }
      const pts: [number, number][] = [[a.open ? p.x + a.w : p.x + a.w / 2, way![0].y]]
      for (let i = 1; i < way!.length; i++) { const u = upright.get(way![i - 1].id); if (u !== undefined && Math.abs(way![i].y - way![i - 1].y) > 1) pts.push([u, way![i - 1].y], [u, way![i].y]) }
      const e = way!.at(-1)!
      pts.push([b.open ? q.x : q.x + b.w / 2, e.y])
      const label = { x: left[way![0].rank] + wide[way![0].rank] + gap / 2 + 4, y: way![1].y }, free = left[e.rank] + (b.w < 140 ? 8 : b.open ? -25 : -14)
      return { path: rounded(pts), label, mid: { x: l.answer && b.w < 140 && way!.length === 2 ? Math.min(left[e.rank] + 30, Math.max(free, label.x + l.answer.length * 3.6 + 24)) : free, y: e.y } }
    }),
  }
}

/** Moves a finished line down. */
export const lower = <T extends Placed['lines'][number]>(l: T, by: number): T => ({ ...l, path: l.path.replace(/(-?[\d.]+(?:e-?\d+)?),(-?[\d.]+(?:e-?\d+)?)/g, (_, a, b) => `${a},${+b + by}`), label: { x: l.label.x, y: l.label.y + by }, mid: { x: l.mid.x, y: l.mid.y + by } })

export interface Spot { x: number; y: number }
/** The same nodes and lines where you put them. A step without a place goes next to the one it follows, and lines look for a way around the cards. */
export function arrange(boxes: Box[], lines: Line[], places: Record<string, Spot>, gap = 58): Placed {
  const at: Placed['boxes'] = {}, box = new Map(boxes.map(b => [b.id, b]))
  for (const b of boxes) if (places[b.id]) at[b.id] = { x: places[b.id].x, y: places[b.id].y }
  const taken = (b: Box, p: Spot) => boxes.some(o => at[o.id] && p.x < at[o.id].x + o.w + 16 && p.x + b.w + 16 > at[o.id].x && p.y < at[o.id].y + o.h + 16 && p.y + b.h + 16 > at[o.id].y)
  const put = (b: Box, p: Spot) => { while (taken(b, p)) p = { ...p, y: p.y + 24 }; at[b.id] = p }
  for (const b of boxes) if (b.grown && at[b.id]) { const p = at[b.id]; delete at[b.id]; put(b, p) }
  for (let more = true; more;) {
    more = false
    for (const b of boxes) {
      const from = at[b.id] ? [] : lines.filter(l => l.to === b.id && !l.back && at[l.from]).map(l => box.get(l.from)!)
      if (!from.length) continue
      const last = from.reduce((a, o) => at[o.id].x + o.w > at[a.id].x + a.w ? o : a)
      put(b, { x: at[last.id].x + last.w + gap, y: at[last.id].y + last.at - b.at }); more = true
    }
  }
  for (const b of boxes) if (b.late && !at[b.id]) { const to = lines.find(l => l.from === b.id && at[l.to]); if (to) put(b, { x: at[to.to].x - gap - b.w, y: at[to.to].y + box.get(to.to)!.at - b.at }) }
  const low = () => Math.max(0, ...boxes.flatMap(b => at[b.id] ? [at[b.id].y + b.h] : [])), left = () => Math.min(...Object.values(at).map(p => p.x), 0)
  for (const b of boxes) if (!at[b.id]) put(b, { x: left(), y: low() + 40 })

  const walls = boxes.map(b => ({ id: b.id, x1: at[b.id].x - 6, x2: at[b.id].x + b.w + 6, y1: at[b.id].y - 4, y2: at[b.id].y + b.h + 4 }))
  const hits = (a: Spot, b: Spot, but?: string) => walls.reduce((n, w) => n + Number(w.id !== but && Math.max(a.x, b.x) > w.x1 && Math.min(a.x, b.x) < w.x2 && Math.max(a.y, b.y) > w.y1 && Math.min(a.y, b.y) < w.y2), 0)
  const levels = [...new Set(walls.flatMap(w => [w.y1 - 12, w.y2 + 12]))]
  return {
    boxes: at, width: Math.max(...walls.map(w => w.x2)) - left(), height: low(),
    lines: lines.map(l => {
      const a = box.get(l.from), b = box.get(l.to)
      if (!a || !b) return { path: '', label: { x: 0, y: 0 }, mid: { x: 0, y: 0 } }
      const p = at[a.id], q = at[b.id], out = p.x + a.w, into = q.x, y1 = p.y + a.at, y2 = q.y + b.at, room = into - out, g = room > 0 ? Math.max(9, Math.min(gap / 2, room / 2)) : gap / 2
      const u = out + g, v = into - g, start: Spot = { x: a.open ? out : out - a.w / 2, y: y1 }, end: Spot = { x: b.open ? into : into + b.w / 2, y: y2 }
      let best = { cost: Infinity, c: y2 }
      for (const c of [y2, y1, ...levels]) {
        const cost = 900 * (hits(start, { x: u, y: y1 }, a.id) + hits({ x: u, y: y1 }, { x: u, y: c }) + hits({ x: u, y: c }, { x: v, y: c }) + hits({ x: v, y: c }, { x: v, y: y2 }) + hits({ x: v, y: y2 }, end, b.id))
          + Math.abs(c - y1) + Math.abs(v - u) + Math.abs(y2 - c) + (c !== y1 && Math.abs(v - u) > 1 ? 20 : 0) + (c !== y2 && Math.abs(v - u) > 1 ? 24 : 0)
        if (cost < best.cost) best = { cost, c }
      }
      const c = best.c, right = v >= u ? 1 : -1, wide = (l.answer?.length ?? 0) * 3.6 + 12
      return {
        path: rounded([[start.x, y1], [u, y1], [u, c], [v, c], [v, y2], [end.x, y2]]),
        label: { x: Math.abs(v - u) > wide * 2 + 30 ? u + right * wide : u, y: c === y1 ? y1 : c }, mid: { x: into - (b.w < 140 ? -8 : b.open ? 25 : 14), y: y2 },
      }
    }),
  }
}
