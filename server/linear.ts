import { randomUUID } from 'node:crypto'
import { LINEAR_API } from './config.ts'
import { findings, projects } from './db.ts'
import { dropLinear, kept, linearAuth, storeLinear } from './signin.ts'
import { milestoneOf } from './milestones.ts'
import { teamOf } from './teams.ts'
import type { Finding } from './types.ts'

/** Whether there is a key or a sign-in. */
export const getKey = kept
export const disconnect = dropLinear

async function gql<T>(query: string, variables: object = {}, key?: string): Promise<T> {
  const auth = key ?? await linearAuth()
  if (!auth) throw new Error('Linear is not connected yet')
  const res = await fetch(LINEAR_API, { method: 'POST', headers: { 'content-type': 'application/json', authorization: auth }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20_000) })
  const body: any = await res.json().catch(() => null)
  if (res.status === 401) throw new Error(key ? 'Linear did not accept the API key' : 'Linear did not accept the sign-in. Connect it again in Settings.')
  if (!res.ok || body?.errors?.length) throw new Error(`Linear: ${body?.errors?.[0]?.extensions?.userPresentableMessage ?? body?.errors?.[0]?.message ?? `HTTP ${res.status}`}`)
  return body.data
}

export async function connect(key: string) {
  if (!/^lin_api_[A-Za-z0-9]+$/.test(key)) throw new Error('That does not look like a Linear personal API key. They start with lin_api_.')
  const who = await workspace(key)
  await storeLinear(key)
  return who
}

export interface Workspace { user: string; organisation: string; teams: { id: string; name: string; key: string; projects: { id: string; name: string }[] }[] }
export async function workspace(key?: string): Promise<Workspace> {
  const d = await gql<any>('{ viewer { name organization { name } } teams(first: 50) { nodes { id name key projects(first: 100) { nodes { id name } } } } }', {}, key)
  return { user: d.viewer.name, organisation: d.viewer.organization.name, teams: d.teams.nodes.map((t: any) => ({ ...t, projects: t.projects.nodes })) }
}

export async function createProject(name: string, teamId: string): Promise<{ id: string; name: string }> {
  const d = await gql<any>('mutation($input: ProjectCreateInput!) { projectCreate(input: $input) { success project { id name } } }', { input: { name, teamIds: [teamId] } })
  return d.projectCreate.project
}

const ISSUE = 'id identifier url state { name type }'
const PRIORITY = { high: 2, medium: 3, low: 4 }
const store = (findingId: number, i: any) => findings.setLinear(findingId, { id: i.id, identifier: i.identifier, url: i.url, state: i.state?.name, done: i.state?.type === 'completed' })

export const issueBody = (f: Finding) => [f.detail, f.suggestion && `**Suggested change**\n\n${f.suggestion}`, f.pain && `**What people say about similar products** (${f.pain.people} people)\n\n${f.pain.quotes.slice(0, 3).map(q => `> ${q.text.replace(/\s+/g, ' ')}\n> [${q.from}](${q.url})`).join('\n\n')}`, f.proof?.verdict === 'confirmed' && `**How it was checked**\n\n${[f.proof.steps, f.proof.saw, f.proof.code].filter(Boolean).join('\n\n')}`, f.evidence && `**Evidence**\n\n${f.evidence}`, `_From Wurstcase: ${f.source}, effort ${f.effort}, team ${teamOf(f).name}, milestone ${milestoneOf(f).name}._`].filter(Boolean).join('\n\n')

/** Creates the issue once. The id is chosen and saved first, so a retry after a lost reply finds the same issue. */
export async function pushFinding(id: number) {
  const f = await findings.get(id); if (!f) throw new Error('This finding no longer exists')
  if (f.linearIdentifier) return f
  const p = (await projects.get(f.projectId))!
  if (!p.config.linearTeamId) throw new Error(`Choose a Linear team for ${p.name} first`)
  if (!await getKey()) throw new Error('Linear is not connected yet')
  const issueId = f.linearId ?? randomUUID()
  if (!f.linearId) await findings.setLinear(id, { id: issueId })
  else {
    const d = await gql<any>(`query($ids: [ID!]) { issues(filter: { id: { in: $ids } }) { nodes { ${ISSUE} } } }`, { ids: [issueId] })
    if (d.issues.nodes[0]) { await store(id, d.issues.nodes[0]); return (await findings.get(id))! }
  }
  const input = { id: issueId, teamId: p.config.linearTeamId, ...(p.config.linearProjectId && { projectId: p.config.linearProjectId }), title: f.title, description: issueBody(f), priority: PRIORITY[f.severity] }
  const d = await gql<any>(`mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { ${ISSUE} } } }`, { input })
  await store(id, d.issueCreate.issue)
  return (await findings.get(id))!
}

/** Open issues of a team or a Linear project, for building what others asked for there. */
export async function openIssues(teamId: string, projectId: string, most: number, words = '') {
  const filter = { team: { id: { eq: teamId } }, ...(projectId && { project: { id: { eq: projectId } } }), state: { type: { nin: ['completed', 'canceled'] } }, ...(words && { searchableContent: { contains: words } }) }
  const d = await gql<any>(`query($filter: IssueFilter!, $first: Int!) { issues(first: $first, orderBy: updatedAt, filter: $filter) { nodes { ${ISSUE} title description priority labels { nodes { name } } } } }`, { filter, first: most })
  return d.issues.nodes as { id: string; identifier: string; url: string; title: string; description: string | null; priority: number; state: { name: string; type: string }; labels: { nodes: { name: string }[] } }[]
}
/** The states of a team that are not done yet, to choose from. */
export async function openStates(teamId: string): Promise<string[]> {
  const d = await gql<any>('query($id: String!) { team(id: $id) { states { nodes { name type position } } } }', { id: teamId })
  return d.team.states.nodes.filter((s: any) => !['completed', 'canceled'].includes(s.type)).sort((a: any, b: any) => a.position - b.position).map((s: any) => s.name)
}
/** Ties a finding to the issue it came from, so it is not created there a second time. */
export const tie = (findingId: number, issue: { id: string }) => store(findingId, issue)

/** Brings issue states back, so the factory shows what is done. */
export async function syncStates() {
  if (!await getKey()) return 0
  const linked = (await findings.all()).filter(f => f.linearIdentifier && !f.linearDone)
  for (let i = 0; i < linked.length; i += 50) {
    const batch = linked.slice(i, i + 50)
    const d = await gql<any>(`query($ids: [ID!]) { issues(first: 50, includeArchived: true, filter: { id: { in: $ids } }) { nodes { ${ISSUE} } } }`, { ids: batch.map(f => f.linearId) })
    for (const issue of d.issues.nodes) {
      const f = batch.find(b => b.linearId === issue.id)
      if (f && (f.linearState !== issue.state?.name)) await store(f.id, issue)
    }
  }
  return linked.length
}
