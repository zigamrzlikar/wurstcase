import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { DATA_DIR, executable, githubCli, locate } from './config.ts'
import { atomic, findings, runs } from './db.ts'
import { git } from './discover.ts'
import { newestBranch } from './source.ts'
import { gitEnv } from './system.ts'
import { onThisComputer } from './scope.ts'
import type { Finding, Project, PullRequest, Repo, Retest } from './types.ts'

const exec = promisify(execFile)
const quiet = () => ({ ...gitEnv(), GH_PROMPT_DISABLED: '1' })
async function run(program: 'git' | 'gh', args: string[], cwd: string, signal?: AbortSignal) {
  const bin = program === 'gh' ? githubCli() : locate('git')
  if (!bin) throw new Error(`Install ${program === 'gh' ? "GitHub's program gh from https://cli.github.com" : 'Git'} to use GitHub.`)
  return (await exec(...executable(bin, args), { cwd, signal, windowsHide: true, timeout: 180_000, maxBuffer: 1e7, env: quiet() })).stdout.trim()
}

/** "owner/name", also for SSH host names such as github-work. Null when the code is not on GitHub. */
export const githubName = (remote: string) => /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|(?:ssh:\/\/)?git@github[\w.-]*[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(remote.trim())?.[1] ?? null
const origin = (r: Repo) => git(r.path, 'config', '--get', 'remote.origin.url')
const seen = new Map<string, boolean>()
export const onGithub = (r: Repo) => { if (!seen.has(r.path)) seen.set(r.path, !!githubName(origin(r))); return seen.get(r.path)! }
export const canFix = (p: Pick<Project, 'repos'>) => p.repos.some(onGithub)

/** Each finding gets its own clones. Your checkouts, and the clones other jobs read, are never written to. */
export const fixRoot = (findingId: number) => join(DATA_DIR, 'fixes', String(findingId))
export const forget = (findingId: number) => rmSync(fixRoot(findingId), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 })
export interface Checkout { repo: Repo; dir: string; github: string; base: string; /** A branch that now holds what was in the clone and nowhere else. */ kept?: string }

/** Changes in a clone that GitHub does not have, such as yours after you went on with an agent there. */
export const unsaved = (dir: string) => changedFiles(dir).length > 0 || !!git(dir, 'log', '--oneline', '-1', 'HEAD', '--branches', '--not', '--remotes')
/** Puts them on a branch of their own before the clone is used again. */
async function keepWork(dir: string): Promise<string | undefined> {
  const dirty = changedFiles(dir).length > 0
  if (!dirty && !git(dir, 'log', '--oneline', '-1', 'HEAD', '--not', '--remotes', '--branches=kept/*')) return
  if (dirty) await commit(dir, 'Work in progress, kept by Wurstcase', false)
  const name = `kept/${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`
  await run('git', ['branch', '--force', name, 'HEAD'], dir)
  return name
}
/** Removes clones nobody needs: without an open pull request, not touched for two weeks, and with nothing in them that is only there. */
export async function tidyClones(now = Date.now()) {
  // A server for others may share a folder with somebody's own Wurstcase, whose findings it does not know.
  if (!onThisComputer()) return
  const root = join(DATA_DIR, 'fixes')
  if (!existsSync(root)) return
  for (const id of readdirSync(root).filter(x => /^\d+$/.test(x))) {
    const f = await findings.get(+id)
    if (f && (f.working || f.fix?.prs.some(p => p.state === 'open') || (await runs.active()).some(r => r.params.findingId === f.id) || now - Math.max(f.fix?.at ?? 0, ...(await runs.forFinding(f.id)).map(r => r.finishedAt ?? now)) < 14 * 86_400_000)) continue
    if (!hasOwnWork(+id)) forget(+id)
  }
}
export const hasOwnWork = (findingId: number) => { const root = fixRoot(findingId); return existsSync(root) && readdirSync(root).some(x => existsSync(join(root, x, '.git')) && unsaved(join(root, x))) }

/** Brings the clones to the newest main branch, or to the branch of an open pull request, with whatever you pushed to it. */
export async function checkout(p: Project, findingId: number, prs: PullRequest[], signal?: AbortSignal): Promise<Checkout[]> {
  const root = fixRoot(findingId), out: Checkout[] = []
  for (const repo of p.repos.filter(onGithub)) {
    const remote = origin(repo), dir = join(root, repo.name), pr = prs.find(x => x.repo === repo.name)
    let kept: string | undefined
    if (!existsSync(join(dir, '.git'))) {
      rmSync(dir, { recursive: true, force: true }); mkdirSync(root, { recursive: true })
      await run('git', ['clone', '--quiet', '--no-checkout', '--reference-if-able', repo.path, '--dissociate', remote, dir], root, signal)
      for (const k of ['user.name', 'user.email']) { const v = git(repo.path, 'config', k); if (v) await run('git', ['config', k, v], dir) }
    } else { kept = await keepWork(dir); await run('git', ['fetch', '--quiet', '--prune', 'origin'], dir, signal) }
    const base = pr ? `origin/${pr.base}` : newestBranch(dir)
    if (!base) throw new Error(`${repo.name} has no main, master or develop branch on GitHub`)
    if (pr && !git(dir, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${pr.branch}`)) throw new Error(`The branch ${pr.branch} is no longer on GitHub`)
    await run('git', ['checkout', '--quiet', '--force', '--detach', pr ? `origin/${pr.branch}` : base], dir, signal)
    await run('git', ['clean', '-fdxq'], dir, signal)
    out.push({ repo, dir, github: githubName(remote)!, base: base.replace('origin/', ''), ...(kept && { kept }) })
  }
  return out
}

export const changedFiles = (dir: string) => git(dir, 'status', '--porcelain', '--untracked-files=all', '--no-renames').split('\n').filter(Boolean).map(l => l.replace(/^\s*\S+\s+/, '').replace(/^"|"$/g, ''))
export async function commit(dir: string, message: string, amend: boolean) {
  await run('git', ['add', '-A'], dir)
  await run('git', ['-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '--no-gpg-sign', ...(amend ? ['--amend'] : []), '-m', message], dir)
}

const MARK = ['<!-- factory:retest -->', '<!-- /factory:retest -->']
export const withRetest = (body: string, text: string) => {
  const part = `${MARK[0]}\n${text}\n${MARK[1]}`, from = body.indexOf(MARK[0]), to = body.indexOf(MARK[1])
  return from >= 0 && to > from ? body.slice(0, from) + part + body.slice(to + MARK[1].length) : `${body.trim()}\n\n${part}`
}
/** A later change is added above the retest, so the text still tells the whole story. */
export const withChange = (body: string, summary: string) => { const at = body.indexOf(MARK[0]), text = `### Improved after a retest\n\n${summary}\n\n`; return at < 0 ? `${body.trim()}\n\n${text}` : body.slice(0, at) + text + body.slice(at) }
export const RETEST_TITLE: Record<Retest['verdict'], string> = { fixed: 'Fixed', still_there: 'Still there', could_not_tell: 'Could not tell' }
export const retestText = (r: Retest) => `### Retest: ${RETEST_TITLE[r.verdict].toLowerCase()}\n\n${r.who} used the changed product again.\n\n${r.saw}\n\n**Steps:** ${r.steps || 'none recorded'}${r.broke.length ? `\n\n**Also noticed around it:**\n${r.broke.map(b => `- ${b}`).join('\n')}` : ''}`

/** Pushes one repository's commit and opens its draft, or adds to the one that is already open. Never forces, never merges. */
export async function publish(c: Checkout, branch: string, title: string, body: string, signal: AbortSignal): Promise<Pick<PullRequest, 'number' | 'url' | 'state'>> {
  await run('git', ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`], c.dir, signal)
  const [open] = JSON.parse(await run('gh', ['pr', 'list', '-R', c.github, '--head', branch, '--state', 'open', '--json', 'number,url'], c.dir, signal))
  if (open) return { ...open, state: 'open' }
  const url = (await run('gh', ['pr', 'create', '-R', c.github, '--draft', '--head', branch, '--base', c.base, '--title', title, '--body', body], c.dir, signal)).split('\n').at(-1)!
  return { url, number: Number(url.split('/').at(-1)), state: 'open' }
}
export async function writeRetest(pr: PullRequest, text: string, change?: string) {
  const { body } = JSON.parse(await run('gh', ['pr', 'view', String(pr.number), '-R', pr.github, '--json', 'body'], DATA_DIR))
  await run('gh', ['pr', 'edit', String(pr.number), '-R', pr.github, '--body', withRetest(change ? withChange(body, change) : body, text)], DATA_DIR)
}

/** The labels of the project's own repositories, to choose from. */
export async function githubLabels(p: Pick<Project, 'repos'>): Promise<string[]> {
  const names = [...new Set(p.repos.filter(onGithub).map(r => githubName(origin(r))!))]
  const lists = await Promise.all(names.map(async repo => JSON.parse(await run('gh', ['label', 'list', '-R', repo, '--limit', '40', '--json', 'name'], DATA_DIR) || '[]').map((l: { name: string }) => l.name)))
  return [...new Set<string>(lists.flat())]
}

/** The GitHub repositories of a project, as owner/name. */
export const namesOf = (p: Pick<Project, 'repos'>) => [...new Set(p.repos.filter(onGithub).map(r => githubName(origin(r))!))]
export interface Pull { github: string; number: number; title: string; body: string; url: string; branch: string; draft: boolean; state: 'open' | 'merged'; at: number }
/** The open pull requests of a repository, and those merged last. */
export async function githubPulls(repo: string): Promise<Pull[]> {
  const list = async (state: Pull['state']) => (JSON.parse(await run('gh', ['pr', 'list', '-R', repo, '--state', state, '--limit', '60', '--json', 'number,title,body,url,headRefName,isDraft,createdAt'], DATA_DIR).catch((e: any) => {
    const why = String(e.stderr || e.message)
    throw new Error(/auth login|HTTP 401/.test(why) ? 'GitHub is not signed in' : why.trim().split('\n')[0].slice(0, 160))
  }) || '[]') as any[]).map((p): Pull => ({ github: repo, number: p.number, title: p.title, body: p.body ?? '', url: p.url, branch: p.headRefName, draft: p.isDraft, state, at: Date.parse(p.createdAt) }))
  return (await Promise.all([list('open'), list('merged')])).flat()
}

export interface Issue { repo: string; number: number; title: string; body: string; url: string; labels: { name: string }[] }
/** Open issues of the project's own repositories, or of another one, through the GitHub sign-in you already have. */
export async function githubIssues(p: Pick<Project, 'repos'>, other: string, search: string, most: number, signal: AbortSignal): Promise<Issue[]> {
  if (other && !/^[\w.-]+\/[\w.-]+$/.test(other)) throw new Error('A GitHub repository is written as owner/name')
  const names = other ? [other] : [...new Set(p.repos.filter(onGithub).map(r => githubName(origin(r))!))]
  if (!names.length) throw new Error('This project is not on GitHub. Name a repository in the set-up of this step.')
  const lists = await Promise.all(names.map(async repo => {
    const said = await run('gh', ['issue', 'list', '-R', repo, '--state', 'open', '--limit', String(most), ...(search ? [`--search=${search}`] : []), '--json', 'number,title,body,labels,url'], DATA_DIR, signal).catch((e: any) => {
      if (e.code === 'ENOENT') throw new Error('Install GitHub\'s program gh to read issues, from https://cli.github.com')
      const why = String(e.stderr ?? e.message)
      if (/disabled issues/.test(why)) return '[]'
      throw new Error(/auth login|HTTP 401/.test(why) ? 'GitHub is not signed in. Sign in under Settings, Connections.' : `GitHub: ${why.trim().split('\n')[0].slice(0, 200)}`)
    })
    return (JSON.parse(said || '[]') as Omit<Issue, 'repo'>[]).map(i => ({ ...i, repo }))
  }))
  // One from each repository in turn, so a busy one does not push out the others.
  return Array.from({ length: Math.max(0, ...lists.map(l => l.length)) }, (_, i) => lists.flatMap(l => l[i] ?? [])).flat().slice(0, most)
}

const STATE = 'number,url,state'
/** Finds the pull request of an agent in the cloud by the mark it was told to write. */
async function arrived(f: Finding): Promise<boolean> {
  const w = f.fix!.cloud!, mark = markOf(f.fix!.runId)
  const all: any[] = JSON.parse(await run('gh', ['pr', 'list', '-R', w.github, '--state', 'all', '--limit', '60', '--json', `${STATE},body,title,headRefName,baseRefName,headRefOid,files`], DATA_DIR))
  const pr = all.find(p => p.body?.includes(mark) || p.headRefName === mark)
  return atomic(async () => {
    const now = await findings.get(f.id)
    if (now?.fix?.cloud?.state !== 'working') return false
    if (!pr) { if (Date.now() - w.at > 86_400_000) await findings.setFix(f.id, { ...now.fix, cloud: { ...w, state: 'silent' } }); return false }
    const state = pr.state.toLowerCase() as PullRequest['state']
    await findings.setFix(f.id, { ...now.fix, result: 'opened', title: pr.title, branch: pr.headRefName, cloud: { ...w, state: 'opened' }, prs: [{ repo: w.repo, github: w.github, number: pr.number, url: pr.url, branch: pr.headRefName, base: pr.baseRefName, commit: pr.headRefOid, files: (pr.files ?? []).map((x: any) => x.path), state }] })
    return state === 'open'
  })
}
export const markOf = (runId: number) => `factory-cloud-${runId}`

/** Learns which pull requests you merged or closed, and gives back the findings whose change just arrived from the cloud. */
export async function syncPulls(): Promise<Finding[]> {
  const news: Finding[] = []
  for (const f of await findings.all()) {
    if (f.fix?.cloud?.state === 'working') { if (await arrived(f).catch(e => { console.error(`Pull requests of ${f.fix!.cloud!.github}: ${e.message}`); return false })) news.push(f); continue }
    if (!f.fix?.prs.some(p => p.state === 'open')) continue
    const prs = await Promise.all(f.fix.prs.map(async p => p.state !== 'open' ? p : { ...p, state: JSON.parse(await run('gh', ['pr', 'view', String(p.number), '-R', p.github, '--json', 'state'], DATA_DIR)).state.toLowerCase() as PullRequest['state'] }))
    if (!prs.some(p => p.state === 'open') && !hasOwnWork(f.id)) forget(f.id)
    if (prs.some((p, i) => p.state !== f.fix!.prs[i].state)) await atomic(async () => { const now = await findings.get(f.id); if (now?.fix) await findings.setFix(f.id, { ...now.fix, prs: now.fix.prs.map(p => prs.find(x => x.url === p.url) ? { ...p, state: prs.find(x => x.url === p.url)!.state } : p) }) })
  }
  return news
}
