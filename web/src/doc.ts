/* A written report, taken apart so the page can show tasks, facts and chapters as what they are. Whatever fits no shape stays as it was written. */
export interface Item { title: string; weight?: 'high' | 'medium' | 'low'; size?: 'S' | 'M' | 'L'; text: string; done?: string }
export type Block = { type: 'text'; text: string } | { type: 'facts'; rows: [label: string, text: string][] } | { type: 'items'; ordered: boolean; items: Item[] }
export interface Chapter { kicker?: string; title: string; blocks: Block[] }
export interface Doc { intro: Block[]; chapters: Chapter[] }

const MARK = /^(?:[-*]|\d+\.)\s+/, BOLD = /^\*\*([^*]+?)\*\*\s*([:.]?)\s*([\s\S]*)$/

/** Paragraphs, without cutting code in half. */
function chunks(lines: string[]): string[] {
  const out: string[] = []; let now: string[] = [], code = false
  const end = () => { if (now.length) out.push(now.join('\n')); now = [] }
  for (const l of lines) { if (/^\s*```/.test(l)) code = !code; if (!code && !l.trim()) end(); else now.push(l) }
  end(); return out
}
/** “**Name**: text” or “**Name.** text”. Bold words in the middle of a sentence are not a name. */
function named(s: string): [name: string, rest: string] | null {
  const m = BOLD.exec(s); if (!m) return null
  const [, name, sign, rest] = m
  return sign || /[:.!?]$/.test(name) || !rest || rest.startsWith('(') ? [name.replace(/[:.]$/, '').trim(), rest.trim()] : null
}
function itemsOf(chunk: string): Block | null {
  const lines = chunk.split('\n')
  if (!MARK.test(lines[0]) || lines.some(l => /^\s*```/.test(l) || /^\s+(?:[-*]|\d+\.)\s/.test(l))) return null
  const raw: string[] = []; for (const l of lines) MARK.test(l) ? raw.push(l.replace(MARK, '')) : raw[raw.length - 1] += ` ${l.trim()}`
  const items: Item[] = []
  for (const r of raw) {
    const n = named(r); if (!n) return null
    const size = /^\((high|medium|low),\s*([SML])\)\.?\s*/.exec(n[1]), rest = size ? n[1].slice(size[0].length) : n[1], [text, done] = rest.split(/\s*Done when:\s*/)
    items.push({ title: n[0], ...(size && { weight: size[1] as 'high', size: size[2] as 'S' }), text: text.trim(), ...(done && { done: done.trim() }) })
  }
  return { type: 'items', ordered: /^\d/.test(lines[0]), items }
}
function factOf(chunk: string): Block | null {
  const n = named(chunk)
  return n && n[1] && !n[1].startsWith('(') && n[0].length <= 32 && !/[.!?]\*\*/.test(chunk.slice(0, n[0].length + 6)) ? { type: 'facts', rows: [n] } : null
}
function blocksOf(lines: string[]): Block[] {
  const out: Block[] = []
  for (const c of chunks(lines)) {
    const b = itemsOf(c) ?? factOf(c) ?? { type: 'text' as const, text: c }, last = out.at(-1)
    if (b.type === 'items' && last?.type === 'items' && last.ordered === b.ordered) last.items.push(...b.items)
    else if (b.type === 'facts' && last?.type === 'facts') last.rows.push(...b.rows)
    else if (b.type === 'text' && last?.type === 'text') last.text += `\n\n${b.text}`
    else out.push(b)
  }
  return out
}
export function readDoc(markdown: string): Doc {
  const parts: { head?: string; lines: string[] }[] = [{ lines: [] }]; let code = false
  for (const l of markdown.split('\n')) {
    if (/^\s*```/.test(l)) code = !code
    const h = !code && /^(#{1,2})\s+(.+)$/.exec(l)
    // The page already carries the title of the report.
    if (h && h[1] === '#' && parts.length === 1) continue
    if (h) parts.push({ head: h[2].trim(), lines: [] }); else parts.at(-1)!.lines.push(l)
  }
  const [intro, ...rest] = parts
  return { intro: blocksOf(intro.lines), chapters: rest.map(p => { const t = p.head!.replace(/^\d+\.\s+/, ''), [, kicker, title] = /^((?:Phase|Step|Week) \d+)[:.]?\s+(.+)$/.exec(t) ?? [null, undefined, t]; return { ...(kicker && { kicker }), title, blocks: blocksOf(p.lines) } }) }
}

/** Text somebody posts as it is, apart from the tables in it. A table needs a line of dashes under its first row. */
export function withTables(text: string): { table: boolean; text: string }[] {
  const lines = text.split('\n'), row = (l?: string) => !!l && /^\s*\|.*\|\s*$/.test(l), rule = (l?: string) => !!l && /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/.test(l)
  const out: { table: boolean; text: string }[] = [], put = (table: boolean, part: string[]) => { const t = part.join('\n'); if (table ? t : t.trim()) out.push({ table, text: table ? t : t.replace(/^\n+|\n+$/g, '') }) }
  let plain: string[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!(row(lines[i]) && rule(lines[i + 1]))) { plain.push(lines[i]); continue }
    let end = i + 2
    while (row(lines[end])) end++
    put(false, plain); plain = []; put(true, lines.slice(i, end)); i = end - 1
  }
  put(false, plain)
  return out
}
