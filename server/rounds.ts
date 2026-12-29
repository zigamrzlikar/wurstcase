/** Finds out where the weekly marketing of a project stands. What has to happen from that is decided in weekly.ts. */
import { desks, pieces, runs, settings } from './db.ts'
import { mapEach } from './each.ts'
import type { MarketingKind } from './marketing.ts'
import { aged, approved, DAY, earners, newest, rank, readingsLeft } from './marketing-rules.ts'
import { prepare, toWrite } from './pieces.ts'
import type { Desk } from './pieces-types.ts'
import type { Project, Run } from './types.ts'
import { plan, SHAPES, type Known, type Row } from './weekly.ts'

/** Market research comes round only for a market without a fresh verdict, and never behind an answer you gave. */
function settled({ market, markets }: Desk): string | null {
  const said = market.trim().slice(0, 160), m = markets.find(x => x.name === said && !!x.run) ?? markets.find(x => x.name === said)
  if (!said) return markets.length ? 'Choose one of the markets that were found' : null
  return !m?.run ? null : m.ideas.some(i => i.say === 'yes' || i.handed) ? 'You said yes to an idea in this market' : aged(m) ? null : 'This market has its verdict'
}
export async function knownOf(p: Project, gist: (r: Run) => string | null = () => null, now = Date.now()): Promise<Known> {
  const kinds = [...new Set(Object.values(SHAPES).flatMap(s => [...s.first, ...s.second]))], d = await desks.get(p.id), all = await pieces.forProject(p.id), open = all.filter(x => x.status === 'open' && !x.posted), picked = await toWrite(p.id), used = new Set(all.filter(x => x.kind === 'ad').map(x => x.from))
  const each = await mapEach(kinds, async (k): Promise<[MarketingKind, Known['runs'][MarketingKind]]> => { const r = await runs.latest(p.id, k), done = await runs.latest(p.id, k, { status: 'done' }); return [k, r ? { at: r.createdAt, status: r.status, gist: done && gist(done), done: done ? done.finishedAt ?? done.createdAt : null } : undefined] })
  return {
    runs: Object.fromEntries(each), analysed: !!await runs.latest(p.id, 'analyse', { status: 'done' }), rivals: p.config.rivals.some(r => r.say === 'in') || !!(await runs.latest(p.id, 'competitors', { status: 'done' }))?.output?.competitors?.length, viewers: d.viewers.length > 0,
    signals: !!(await runs.latest(p.id, 'm-signals', { status: 'done' }))?.output?.signals?.length, settled: settled(d), picked: picked.length, own: picked.filter(i => i.own).length, noted: d.notes.some(n => now - n.at < 7 * DAY),
    unread: open.filter(x => readingsLeft(x) > 0 && !x.readings.some(r => r.version === newest(x).n)).length, undoubted: open.filter(x => { const r = x.readings.at(-1); return r?.version === newest(x).n && r.findings.some(f => f.stands === undefined) }).length,
    numbers: all.some(x => x.posted && x.numbers.length), earner: earners(rank(all, x => x.pattern).rows, all, now).some(x => !used.has(x.id)),
  }
}
export const planOf = async (p: Project, gist?: (r: Run) => string | null, now = Date.now()): Promise<Row[]> => plan(p.config.again, (await settings.get()).days, await knownOf(p, gist, now), now)
/** Puts text and link together for every piece that has your yes. Uses no agent and sends nothing. */
export async function prepareApproved(projectId: string) {
  for (const x of await pieces.forProject(projectId)) if (x.status === 'open' && !x.posted && approved(x) && x.ready?.version !== newest(x).n) await prepare(x.id).catch(() => {})
}
