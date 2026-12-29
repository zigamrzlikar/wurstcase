/** Brings requests and findings in from other tools: Jira, an add-on of yours, any address that answers with a list, or written by hand. */
import { randomUUID } from 'node:crypto'
import { addons, type Ask, type Source } from './addons.ts'
import { atomic, findings, settings } from './db.ts'
import { githubIssues, onGithub } from './github.ts'
import { getKey, openIssues, tie } from './linear.ts'
import { onThisComputer } from './scope.ts'
import { drop, keep, secret } from './vault.ts'
import { setting, type Ctx, type StageResult } from './stages.ts'
import type { Feed, Finding, Item, Project } from './types.ts'

const OWN_SOURCES = addons.flatMap(a => a.source ?? [])
/** What can be connected, with the words for the form. */
export const FEEDS: Record<string, Omit<Source, 'type' | 'read'>> = {
  ...Object.fromEntries(OWN_SOURCES.map(({ type, read: _, ...x }) => [type, x])),
  jira: { label: 'Jira', at: 'https://your-team.atlassian.net', url: 'The address of your Jira Cloud site.', key: 'API token', hint: 'Made in your Atlassian account under Security, API tokens. Atlassian has no sign-in for programs that cannot keep a secret.', usual: 'statusCategory != Done AND created >= -90d ORDER BY priority DESC, created DESC' },
  list: { label: 'Another tool', at: 'https://…', url: 'Any address that answers with a list of items as JSON, each with a title.', key: 'Token, if it needs one', hint: 'Sent as a bearer token.' },
}
/** Sources that need no set-up here, because you are signed in to them already. */
export const BUILT_IN: Record<string, string> = { github: 'GitHub issues', linear: 'Linear' }
const service = (id: string) => `wurstcase-source-${id}`

export function checkFeed(raw: { name?: unknown; type?: unknown; url?: unknown; user?: unknown; key?: unknown }): Omit<Feed, 'id'> & { key: string } {
  const type = Object.keys(FEEDS).find(t => t === raw.type), name = String(raw.name ?? '').trim().slice(0, 40), user = String(raw.user ?? '').trim().slice(0, 200), key = String(raw.key ?? '').trim()
  if (!type) throw new Error('Choose what to connect')
  let u: URL
  try { u = new URL(String(raw.url ?? '').trim()) } catch { throw new Error('That is not a web address') }
  const local = ['localhost', '127.0.0.1'].includes(u.hostname)
  if (u.username || u.password || (u.protocol !== 'https:' && !(u.protocol === 'http:' && local))) throw new Error('The address must start with https://')
  if (type === 'jira') {
    if (!local && !u.hostname.endsWith('.atlassian.net')) throw new Error('A Jira address looks like https://your-team.atlassian.net')
    if (!/^\S+@\S+$/.test(user) || user.includes(':')) throw new Error('Jira needs the email you sign in with')
    u = new URL(u.origin)
  }
  if (FEEDS[type].path && u.pathname === '/') u.pathname = FEEDS[type].path!
  if (type !== 'list' && !key) throw new Error('This needs a token')
  return { name: name || FEEDS[type].label, type, url: u.href.replace(/\/$/, ''), ...(type === 'jira' && { user }), key }
}
export async function addFeed(raw: Parameters<typeof checkFeed>[0]): Promise<Feed> {
  const { key, ...f } = checkFeed(raw), feed: Feed = { ...f, id: randomUUID().slice(0, 8) }
  // Asked once before it is kept, so a wrong address or token shows now and not in the next workflow.
  await read(feed, { filter: '', product: '', most: 1 }, AbortSignal.timeout(20_000), key || null)
  if (key) await keep(service(feed.id), key)
  await atomic(async () => settings.set({ feeds: [...(await settings.get()).feeds, feed] }))
  return feed
}
export async function removeFeed(id: string) {
  const s = await settings.get()
  if (!s.feeds.some(f => f.id === id)) return
  await drop(service(id))
  await atomic(async () => settings.set({ feeds: (await settings.get()).feeds.filter(f => f.id !== id) }))
}

const text = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]|[\u{e0000}-\u{e007f}]/gu, '').trim().slice(0, max)
/** What a tool calls its items, in the factory's words. */
export function kindOf(...names: unknown[]): string {
  const s = names.flat().map(n => String((n as any)?.name ?? n ?? '')).join(' ').toLowerCase()
  return /\b(bug|defect|incident|error|crash|fault|broken)/.test(s) ? 'bug' : /\b(ux|usability|confus)/.test(s) ? 'ux' : /\b(ui|design|visual)\b/.test(s) ? 'ui' : /\b(feature|story|request|idea|wish|epic|enhancement)/.test(s) ? 'feature' : 'improvement'
}
const weight = (v: unknown): Finding['severity'] => { const s = String((v as any)?.name ?? v ?? '').toLowerCase(); return /high|critical|blocker|urgent|severe|p0|p1/.test(s) ? 'high' : /low|minor|trivial|p4|p5/.test(s) ? 'low' : 'medium' }
const link = (v: unknown) => { try { const u = new URL(String(v)); return /^https?:$/.test(u.protocol) ? u.href.slice(0, 500) : null } catch { return null } }

/** Jira keeps its texts as a tree of blocks. */
export const jiraText = (n: any): string => !n ? '' : typeof n === 'string' ? n : n.type === 'text' ? n.text ?? '' : n.type === 'hardBreak' ? '\n' : `${(n.content ?? []).map(jiraText).join('')}${/^(paragraph|heading|listItem|codeBlock|blockquote|tableRow)$/.test(n.type) ? '\n' : ''}`

async function get(url: string, init: RequestInit, name: string, signal: AbortSignal): Promise<any> {
  // A redirect could carry the token to another address.
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) }).catch(() => null)
  if (!r) throw new Error(`${name} could not be reached`)
  if (r.status === 401 || r.status === 403) throw new Error(`${name} did not accept the sign-in. Remove it in Settings and add it again.`)
  const body: any = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${name} answered ${r.status}${body?.errorMessages?.[0] ? `: ${String(body.errorMessages[0]).slice(0, 200)}` : ''}`)
  if (body === null) throw new Error(`${name} did not answer with JSON`)
  return body
}

async function read(f: Feed, ask: Ask, signal: AbortSignal, given?: string | null): Promise<Item[]> {
  // Somebody else's server must not open whatever address it is given: it could be one inside its own network.
  if (!onThisComputer()) throw new Error('Other tools can be connected only with Wurstcase on your own computer')
  const key = given === undefined ? await secret(service(f.id)) : given, bearer: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {}
  if (!key && f.type !== 'list') throw new Error(`The token of ${f.name} is not stored any more. Add it again in Settings.`)
  if (f.type === 'jira') {
    const q = new URLSearchParams({ jql: ask.filter || FEEDS.jira.usual!, maxResults: String(ask.most), fields: 'summary,description,issuetype,priority,status,labels' })
    const b = await get(`${f.url}/rest/api/3/search/jql?${q}`, { headers: { accept: 'application/json', authorization: `Basic ${Buffer.from(`${f.user}:${key}`).toString('base64')}` } }, f.name, signal)
    if (!Array.isArray(b.issues)) throw new Error(`${f.name} did not send a list of issues`)
    return b.issues.map((i: any) => ({ key: text(i.key, 100), title: i.fields?.summary, text: jiraText(i.fields?.description), kind: kindOf(i.fields?.issuetype, i.fields?.labels ?? []), severity: weight(i.fields?.priority), url: `${f.url}/browse/${encodeURIComponent(i.key)}`, state: i.fields?.status?.name }))
  }
  const own = OWN_SOURCES.find(x => x.type === f.type)
  if (own) return own.read({ ...f, token: key! }, ask, { get: (url, init) => get(url, init, f.name, signal), text, kindOf })
  const b = await get(f.url, { headers: { accept: 'application/json', ...bearer } }, f.name, signal), rows = Array.isArray(b) ? b : ['items', 'results', 'data', 'issues', 'findings', 'requests', 'tickets'].map(k => b?.[k]).find(Array.isArray)
  if (!rows) throw new Error(`${f.name} did not send a list`)
  const words = ask.filter.toLowerCase().split(/\s+/).filter(Boolean)
  return rows.filter((r: any) => r && !r.pull_request).map(fromAnything).filter((i: Item) => words.every(w => `${i.title} ${i.text}`.toLowerCase().includes(w)))
}
/** The usual names tools give the same things. */
export function fromAnything(r: any): Item {
  const first = (...ks: string[]) => ks.map(k => r[k]).find(v => v !== undefined && v !== null && v !== '')
  return { key: text(first('key', 'id', 'uuid', 'number', 'url') ?? first('title', 'summary', 'name', 'subject'), 100), title: first('title', 'summary', 'name', 'subject'), text: first('text', 'description', 'detail', 'body', 'content', 'message'), kind: kindOf(first('type', 'kind', 'category') ?? '', r.labels ?? [], r.tags ?? []), severity: weight(first('severity', 'priority')), url: link(first('html_url', 'url', 'link')), state: first('state', 'status') ?? null }
}

/** Puts items among the findings of a project. One that is there already is only brought up to date. */
export async function takeIn(projectId: string, runId: number, from: { feed: string | null; type: Feed['type'] | 'hand'; name: string }, items: Item[], as = 'auto') {
  const out: { id: number; title: string; fresh: boolean }[] = []
  for (const i of items) {
    const title = text(i.title, 200).replace(/\s+/g, ' ')
    if (!title || !i.key) continue
    const url = i.url && link(i.url), r = await findings.take(projectId, runId, { source: from.name, kind: as === 'auto' ? i.kind : as, title, detail: text(i.text, 6000) || title, evidence: from.type === 'hand' ? 'Written by hand' : url ? `${from.name}, ${url}` : `${from.name}, ${i.key}`, suggestion: '', severity: i.severity, effort: 'M' },
      { feed: from.feed, type: from.type, name: from.name, key: i.key, url: url || null, state: i.state ? text(i.state, 60) : null, at: Date.now(), ...(i.people && { people: i.people }) })
    out.push({ id: r.id, title, fresh: r.fresh })
  }
  return out
}

/** Which source a step reads when it names none: your only one, or the issues of a project that is on GitHub. */
export function sourceOf(p: Pick<Project, 'repos'>, wanted: string, feeds: Feed[]): Feed {
  const own = wanted ? feeds.find(x => x.id === wanted) : feeds.length === 1 ? feeds[0] : null
  if (own) return own
  const id = Object.hasOwn(BUILT_IN, wanted) ? wanted : !wanted && !feeds.length && p.repos.some(onGithub) ? 'github' : null
  if (id) return { id, type: id, name: BUILT_IN[id], url: '' }
  throw new Error(wanted ? 'The source this step reads was removed. Choose another in its set-up.' : feeds.length ? 'Choose a source in the set-up of this step' : 'Nothing is connected yet. Add a source in Settings.')
}
async function fromGithub(p: Project, ask: Ask, signal: AbortSignal): Promise<Item[]> {
  const all = await githubIssues(p, ask.product, ask.filter, ask.most, signal)
  return all.map(i => { const labels = i.labels.map(l => l.name); return { key: `${i.repo}#${i.number}`, title: i.title, text: i.body, kind: kindOf(labels), severity: weight(labels.join(' ')), url: i.url, state: 'Open' } })
}

export async function intake(c: Ctx): Promise<StageResult> {
  const most = setting<number>(c, 'most'), f = sourceOf(c.project, setting<string>(c, 'feed'), (await settings.get()).feeds)
  c.log('step', `Asking ${f.name}`)
  const ask: Ask = { filter: setting<string>(c, 'filter'), product: setting<string>(c, 'product'), most }, { linearTeamId, linearProjectId } = c.project.config
  let issues: Awaited<ReturnType<typeof openIssues>> = []
  if (f.type === 'linear') {
    if (!await getKey()) throw new Error('Linear is not connected yet. Connect it in Settings.')
    if (!linearTeamId) throw new Error(`Choose a Linear team for ${c.project.name} first, in its Linear step`)
    // What the factory sent there itself is known already.
    const ours = new Set((await findings.forProject(c.project.id)).filter(x => x.origin?.type !== 'linear').map(x => x.linearId))
    issues = (await openIssues(linearTeamId, linearProjectId, Math.min(100, most + ours.size), ask.filter)).filter(i => !ours.has(i.id))
  }
  const got = (f.type === 'linear' ? issues.map((i): Item => ({ key: i.identifier, title: i.title, text: i.description, kind: kindOf(i.labels.nodes), severity: i.priority === 1 || i.priority === 2 ? 'high' : i.priority === 4 ? 'low' : 'medium', url: i.url, state: i.state.name }))
    : f.type === 'github' ? await fromGithub(c.project, ask, c.signal) : await read(f, ask, c.signal)).slice(0, most)
  const list = await takeIn(c.project.id, c.run.id, { feed: f.id, type: f.type, name: f.name }, got, setting<string>(c, 'as')), fresh = list.filter(x => x.fresh)
  for (const x of list) { const key = (await findings.get(x.id))?.origin?.key, issue = issues.find(i => i.identifier === key); if (issue) await tie(x.id, issue) }
  c.log('step', `${got.length} items, ${fresh.length} new`)
  return { output: { from: f.name, ids: list.map(x => x.id), added: fresh.map(({ id, title }) => ({ id, title })), known: list.length - fresh.length }, cost: 0 }
}
