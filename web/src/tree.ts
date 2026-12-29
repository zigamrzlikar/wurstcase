/** Where everything on the tree of findings goes. A trunk with areas to both sides, their topics behind them, and the findings of a topic in rows. */
export interface Twig { id: string; name: string; n: number }
export interface Bough { id: string; name: string; twigs: Twig[] }
export interface Rect { x: number; y: number; w: number; h: number }
export interface TwigSpot extends Rect { id: string; area: string; /** The name, next to its findings or above them. */ name: Rect; leaves: Rect; cols: number }
export interface BoughSpot extends Rect { id: string; /** Where the name goes. The rest belongs to its topics. */ label: Rect; twigs: TwigSpot[] }
export interface Tree { /** The zoom at which all of it fits the screen. */ zoom: number; w: number; h: number; left: boolean[]; root: Rect; areas: BoughSpot[]; lines: { area: string; twig?: string; /** It leads to findings, not to a topic. */ leaf?: boolean; path: string }[]; /** Names stand above what they hold, for narrow screens. */ stacked: boolean; /** Names of topics have no room until you come closer. */ quiet: boolean }

/** A finding, and how far the next one is. */
export const LEAF = { w: 224, h: 44, dx: 236, dy: 54 }
/** How far findings stand in from the line of their topic. */
export const INDENT = 30
/** Sizes on the screen that names need to stay readable, whatever the zoom. */
export interface Print { name: number; area: number; /** The most room the name of an area gets. */ wide: number; /** Names of topics only show from closer by, so just a gap is kept for them. */ quiet?: boolean }
const LETTER = 0.56, ROOM = 2.6
const print = (t: Twig) => t.name.length + String(t.n).length + ROOM

interface Sized { twig: Twig; w: number; h: number; name: { w: number; h: number }; cols: number; rows: number }
interface Side { areas: { b: Bough; twigs: Sized[]; h: number; w: number }[]; h: number; w: number }
interface Plan { w: number; h: number; sides: Side[]; mid: number; top: number; z: number; gap: number; apart: number; step: number; stacked: boolean }

function plan(boughs: Bough[], per: number, two: boolean, stacked: boolean, z: number, p: Print): Plan {
  const px = (n: number) => n / z, gap = px(p.quiet ? 3 : 5), apart = px(stacked ? 8 : 14), step = px(stacked ? 8 : 18), title = stacked ? px(p.area * 1.55) : 0, beside = stacked ? step : px(p.wide) + step
  const column = px(Math.max(...boughs.flatMap(b => b.twigs.map(print))) * p.name * LETTER)
  const sized = boughs.map(b => {
    const twigs = b.twigs.map((twig): Sized => {
      const cols = Math.min(per, twig.n), rows = Math.ceil(twig.n / cols), leaves = rows * LEAF.dy - (LEAF.dy - LEAF.h), line = px(p.quiet ? 5 : p.name * (stacked ? 1.45 : 1.65))
      const name = { w: stacked ? px(print(twig) * p.name * LETTER) : column, h: line }
      return { twig, cols, rows, name, w: stacked ? Math.max(INDENT + cols * LEAF.dx, p.quiet ? 0 : name.w) : column + INDENT + cols * LEAF.dx, h: stacked ? line + leaves : Math.max(line, leaves) }
    })
    const own = twigs.reduce((n, t) => n + t.h + gap, -gap)
    return { b, twigs, h: title + Math.max(own, stacked ? 0 : px(p.area * 4.8)), w: Math.max(beside + Math.max(...twigs.map(t => t.w)), stacked ? px(Math.min((b.name.length + 6) * p.area * LETTER, p.wide)) : 0) }
  })
  const sides: Side[] = (two ? [[], []] : [[]]).map(() => ({ areas: [], h: -apart, w: 0 }))
  // The tallest find their side first, so both end up about as tall. Then every side goes back to the order they came in.
  for (const a of [...sized].sort((x, y) => y.h - x.h)) { const s = sides.reduce((x, y) => y.h < x.h ? y : x); s.areas.push(a); s.h += a.h + apart; s.w = Math.max(s.w, a.w) }
  for (const s of sides) s.areas.sort((x, y) => sized.indexOf(x) - sized.indexOf(y))
  const mid = px(stacked ? 12 : 34), top = px(stacked ? 34 : 50)
  return { sides, mid, top, z, gap, apart, step, stacked, w: sides.reduce((n, s) => n + s.w, 0) + mid * sides.length, h: top + Math.max(...sides.map(s => s.h)) }
}

/** The biggest zoom at which this way of arranging it fits. Names keep their size on the screen, so they take more room the further away it is. */
function fitted(boughs: Bough[], per: number, two: boolean, stacked: boolean, view: { w: number; h: number }, p: Print): Plan | null {
  let low = 0.002, high = 1
  const fits = (z: number) => { const at = plan(boughs, per, two, stacked, z, p); return at.w * z <= view.w && at.h * z <= view.h }
  if (fits(1)) return plan(boughs, per, two, stacked, 1, p)
  if (!fits(low)) return null
  for (let i = 0; i < 16; i++) { const z = Math.sqrt(low * high); if (fits(z)) low = z; else high = z }
  return plan(boughs, per, two, stacked, low, p)
}

/** Below this, findings are too thin to see, and the names of topics make room. */
const LEAST = 0.045

/** The zoom that names are sized for. Closer by they keep their size on the screen. Further away than where all of it fits, `fit`, they have no room for that and shrink with the tree. It goes in steps of 5%. */
export const sizedFor = (zoom: number, fit: number) => Math.max(fit, Math.exp(Math.floor(Math.log(zoom) * 20) / 20))

/** Arranges the tree so that it fills a screen of this shape as well as it can. */
export function grow(boughs: Bough[], view: { w: number; h: number }, wish: Print): Tree {
  const none = { zoom: 1, w: 0, h: 0, left: [], root: { x: 0, y: 0, w: 0, h: 0 }, areas: [], lines: [], stacked: false, quiet: false }
  if (!boughs.length) return none
  let best: Plan | undefined, print = wish
  const most = Math.max(...boughs.flatMap(b => b.twigs.map(t => t.n)))
  for (const p of [wish, { ...wish, quiet: true }]) if (!best || best.z < LEAST) for (let per = 1; per <= Math.min(40, most); per++) for (const two of boughs.length > 1 ? [true, false] : [false]) for (const stacked of p.quiet ? [true] : [false, true]) {
    const x = fitted(boughs, per, two, stacked, view, p)
    if (!x) continue
    // Names beside their branches read more like a tree, so they win when it is close.
    if (!best || x.z * (x.stacked ? 1 : 1.6) > best.z * (best.stacked ? 1 : 1.6)) { best = x; print = p }
  }
  // Too low for even that, such as a phone on its side: it gets as tall as it has to, and the rest is a swipe away.
  if (!best) return grow(boughs, { w: Math.max(view.w, 300), h: Math.max(view.h, 200) * 1.25 }, wish)
  const { sides, mid, top, z, gap, apart, step, stacked, w, h } = best, two = sides.length === 2, px = (n: number) => n / z
  const trunk = two ? sides[0].w + mid : mid / 2, lines: Tree['lines'] = [], areas: BoughSpot[] = [], left: boolean[] = []
  const wide = px(stacked ? 116 : 150), root = { x: Math.max(0, Math.min(w - wide, two ? trunk - wide / 2 : 0)), y: 0, w: wide, h: px(stacked ? 28 : 38) }
  const line = (area: string, d: [number, number][], twig?: string) => lines.push({ area, twig, path: bent(d, px(5)) })
  sides.forEach((s, i) => {
    const back = two && i === 0, dir = back ? -1 : 1, from = (d: number, w: number) => back ? trunk - d - w : trunk + d
    // The shorter side stands in the middle of the taller one.
    let y = top + (stacked ? 0 : (h - top - s.h) / 2)
    for (const a of s.areas) {
      const labelH = stacked ? px(print.area * 1.5) : px(print.area * 4.6), start = two ? mid : mid / 2, at = stacked ? y + labelH / 2 : y + a.h / 2
      const label = { x: from(start, stacked ? a.w : px(print.wide)), y: at - labelH / 2, w: stacked ? a.w : px(print.wide), h: labelH }
      line(a.b.id, [[trunk, root.h], [trunk, at], [trunk + dir * start, at]])
      const spine = trunk + dir * (start + (stacked ? step * 0.45 : px(print.wide) + step * 0.4)), out = start + (stacked ? step : px(print.wide) + step), foot = stacked ? y + labelH : at
      let ty = y + (stacked ? px(print.area * 1.55) : (a.h - a.twigs.reduce((n, t) => n + t.h + gap, -gap)) / 2)
      const twigs = a.twigs.map((t): TwigSpot => {
        const ny = stacked ? ty + t.name.h / 2 : ty + t.h / 2, side = stacked ? 0 : t.name.w, held = t.rows * LEAF.dy - (LEAF.dy - LEAF.h), ly = stacked ? ty + t.name.h : ty + (t.h - held) / 2, bx = trunk + dir * (out + side + INDENT / 2)
        const spot = { id: t.twig.id, area: a.b.id, x: from(out, t.w), y: ty, w: t.w, h: t.h, cols: t.cols, name: { x: from(out, t.name.w), y: ny - t.name.h / 2, ...t.name }, leaves: { x: from(out + side + INDENT, t.cols * LEAF.dx - (LEAF.dx - LEAF.w)), y: ly, w: t.cols * LEAF.dx - (LEAF.dx - LEAF.w), h: held } }
        line(a.b.id, [[stacked ? spine : trunk + dir * (start + px(print.wide)), foot], [spine, foot], [spine, ny], [stacked ? trunk + dir * out : bx, ny]], t.twig.id)
        const mids = Array.from({ length: t.rows }, (_, r) => ly + r * LEAF.dy + LEAF.h / 2)
        lines.push({ area: a.b.id, twig: t.twig.id, leaf: true, path: `M${bx},${Math.min(stacked ? ny : mids[0], mids[0])}V${mids[t.rows - 1]}${mids.map((ry, r) => `M${bx},${ry}H${trunk + dir * (out + side + INDENT + ((r === t.rows - 1 ? t.twig.n - r * t.cols : t.cols) - 1) * LEAF.dx + 8)}`).join('')}` })
        ty += t.h + gap
        return spot
      })
      areas.push({ id: a.b.id, x: from(start, a.w), y: Math.min(y, label.y), w: a.w, h: a.h, label, twigs }); left.push(back)
      y += a.h + apart
    }
  })
  return { zoom: z, w, h, left, root, areas, lines, stacked, quiet: !!print.quiet }
}

/** A line with round corners that scale with the tree. */
function bent(p: [number, number][], r: number) {
  const q = p.filter((a, i) => !i || a[0] !== p[i - 1][0] || a[1] !== p[i - 1][1])
  return q.map(([x, y], i) => {
    if (!i) return `M${x},${y}`
    const next = q[i + 1]
    if (!next) return `L${x},${y}`
    const [a, b] = q[i - 1], d = Math.min(r, Math.hypot(x - a, y - b) / 2, Math.hypot(next[0] - x, next[1] - y) / 2), to = (u: number, v: number) => { const l = Math.hypot(u - x, v - y) || 1; return `${x + (u - x) / l * d},${y + (v - y) / l * d}` }
    return `L${to(a, b)}Q${x},${y} ${to(...next)}`
  }).join('')
}

/** A topic that is opened spreads its findings over a card of their own, in the shape of the free space, so all can be read. */
export function unfold(t: TwigSpot, n: number, free: { w: number; h: number }, stacked: boolean, back: boolean, least: number) {
  const pad = 14, size = (cols: number) => ({ w: cols * LEAF.dx - (LEAF.dx - LEAF.w) + pad * 2, h: Math.ceil(n / cols) * LEAF.dy - (LEAF.dy - LEAF.h) + pad * 2 }), side = stacked ? { w: 0, h: 34 } : { w: 270, h: 0 }
  let cols = 1, most = 0
  for (let c = 1; c <= Math.min(n, 12); c++) { const s = size(c), z = Math.min(1.1, free.w / (s.w + side.w), free.h / (s.h + side.h)); if (c > 1 && (s.w + side.w) * least > free.w) break; if (z > most + 1e-6) { most = z; cols = c } }
  const s = size(cols), x = back ? t.leaves.x + t.leaves.w + pad - s.w : t.leaves.x - pad, y = stacked ? t.leaves.y : t.name.y + t.name.h / 2 - s.h / 2
  return { cols, pad, card: { x, y, ...s }, /** The card and its name. */ all: { x: back ? x : x - side.w, y: y - side.h, w: s.w + side.w, h: s.h + side.h } }
}

/** Where the view has to go to show a part of the tree in the middle of the free space. A part that would be too small to read is shown from its beginning. */
export function aim(r: Rect, free: Rect, least: number, most: number, back = false) {
  const zoom = Math.min(most, Math.max(least, Math.min(free.w / r.w, free.h / r.h)))
  const x = r.w * zoom <= free.w + 1 ? free.x + (free.w - r.w * zoom) / 2 - r.x * zoom : back ? free.x + free.w - (r.x + r.w) * zoom : free.x - r.x * zoom
  const y = r.h * zoom <= free.h + 1 ? free.y + (free.h - r.h * zoom) / 2 - r.y * zoom : free.y - r.y * zoom
  return { x, y, zoom }
}
