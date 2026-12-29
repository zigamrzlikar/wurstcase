/** What the first page needs to know, and the checks behind it. */
import { crew } from './agents/crew.ts'
import { accountOf, AGENTS, lookAtUsage } from './agents/index.ts'
import { broken } from './addons.ts'
import { findChromium } from './chromium.ts'
import { githubCli, locate } from './config.ts'
import { afterwards, settings } from './db.ts'
import { onThisComputer } from './scope.ts'
import { findRepos } from './discover.ts'
import { PLANS } from './plan.ts'
import { folder, folders, usualFolders } from './places.ts'
import { say } from './agents/shared.ts'
import type { AgentId, Settings } from './types.ts'
import { mapEach } from './each.ts'

export async function setup() {
  const s = await settings.get(), chosen = await folders(), known = [...new Set([...chosen, ...usualFolders()])]
  const agents = await Promise.all((Object.keys(AGENTS) as AgentId[]).map(async id => { const a = AGENTS[id]; return { id, label: a.label, install: a.install, signIn: a.signIn, ...await accountOf(id, true) } }))
  const gh = githubCli()
  return {
    ready: s.ready, agent: s.agent, apiBilling: s.apiBilling, agents,
    folders: (await mapEach(known, async path => ({ path, chosen: chosen.includes(path), repos: (await findRepos([path])).length }))).filter(f => f.chosen || f.repos > 0),
    tools: { git: !!locate('git'), browser: !!findChromium(), github: !gh ? 'missing' as const : (await say(gh, ['auth', 'token'])).ok ? 'ready' as const : 'signed-out' as const },
    broken,
  }
}
export type Setup = Awaited<ReturnType<typeof setup>>

/** Checks the settings that belong to the set-up. Everything it leaves out stays as it was. */
export function setupPatch(b: any, s: Settings): Partial<Settings> {
  const out: Partial<Settings> = {}
  const known = (v: unknown): v is AgentId => typeof v === 'string' && Object.hasOwn(AGENTS, v)
  if (known(b.agent)) out.agent = b.agent
  // A model of the agent you leave would mean nothing to the next one.
  if (out.agent || 'model' in b || 'effort' in b) {
    const agent = out.agent ?? s.agent, moved = agent !== s.agent
    const { model, effort } = crew({ agent, model: '', effort: '' }, { model: b.model ?? (moved ? '' : s.model), effort: b.effort ?? (moved ? '' : s.effort) })
    Object.assign(out, { model, effort })
  }
  if (b.build && typeof b.build === 'object') {
    const agent = known(b.build.agent) ? b.build.agent : '' as const, over = crew({ agent: agent || (out.agent ?? s.agent), model: '', effort: '' }, b.build)
    out.build = { agent, model: b.build.model ? over.model : '', effort: over.effort }
  } else if (out.agent && out.agent !== s.agent && !s.build.agent) out.build = { agent: '', model: '', effort: '' }
  if (out.agent || out.build) afterwards(() => void lookAtUsage())
  if (PLANS.some(x => x[0] === b.plans)) out.plans = b.plans
  if (b.pictures && typeof b.pictures === 'object') out.pictures = { on: typeof b.pictures.on === 'boolean' ? b.pictures.on : s.pictures.on, detail: ['medium', 'high'].includes(b.pictures.detail) ? b.pictures.detail : s.pictures.detail }
  if (typeof b.apiBilling === 'boolean') out.apiBilling = b.apiBilling
  // A folder is one on the computer of whoever asks. On a server it would be the server's.
  if (!onThisComputer() && ('folders' in b || 'knowledge' in b)) throw new Error('Folders can be chosen only with Wurstcase on your own computer')
  if (Array.isArray(b.folders)) out.folders = [...new Set<string>(b.folders.slice(0, 20).map(folder))]
  if (typeof b.knowledge === 'string') out.knowledge = b.knowledge.trim() ? folder(b.knowledge) : ''
  if (Array.isArray(b.keepOut)) out.keepOut = b.keepOut.slice(0, 40).map((x: unknown) => String(x).trim().slice(0, 100)).filter(Boolean)
  if (typeof b.ready === 'boolean') out.ready = b.ready
  return out
}
