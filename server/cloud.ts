/** Hands a finding to a Claude Code session on the web, which works from what is on GitHub and opens a draft there. */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { executable } from './config.ts'
import { stopTool } from './process-tree.ts'
import { AGENTS, ready } from './agents/index.ts'
import { atomic, findings } from './db.ts'
import { none, noTestFor } from './failing.ts'
import { closes, designText } from './fix.ts'
import { checkout, forget, hasOwnWork, markOf, type Checkout } from './github.ts'
import { git } from './discover.ts'
import type { Ctx, StageResult } from './stages.ts'
import { learned, told } from './told.ts'
import type { Finding } from './types.ts'

/** The repository the problem is in: the one whose files the finding names, or else the one that serves the page. */
export function repoOf(f: Finding, all: Checkout[], devRepo: string): Checkout {
  const paths = `${f.proof?.code ?? ''} ${f.evidence} ${f.detail}`.replaceAll('\\', '/').match(/[\w@.()[\]-]+(?:\/[\w@.()[\]-]+)+\.\w+/g) ?? []
  const hits = (x: Checkout) => paths.filter(p => existsSync(join(x.dir, p)) || (p.startsWith(`${x.repo.name}/`) && existsSync(join(x.dir, '..', p)))).length
  return [...all].sort((a, b) => hits(b) - hits(a) || Number(b.repo.path === devRepo) - Number(a.repo.path === devRepo))[0]
}
/** Where the session is, from whatever the command says. */
export function sessionUrl(said: string): string | null {
  const url = /https:\/\/claude\.ai\/code\/[\w/-]+/.exec(said)?.[0], id = /\b(?:session|cse)_[A-Za-z0-9]{8,}\b/.exec(said)?.[0]
  return url ?? (id ? `https://claude.ai/code/${id}` : null)
}

const start = (prompt: string, cwd: string, signal: AbortSignal) => new Promise<{ code: number | null; said: string }>((resolve, reject) => {
  signal.throwIfAborted()
  const bin = AGENTS.claude.find()
  if (!bin) return reject(new Error('Claude Code is not installed'))
  const child = spawn(...executable(bin, ['--cloud', prompt]), { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let said = '', late = false
  const stop = () => stopTool(child)
  const timer = setTimeout(() => { late = true; stop() }, 300_000)
  signal.addEventListener('abort', stop, { once: true })
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { said = (said + d).slice(-20_000) })
  child.on('error', reject)
  child.on('close', code => {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    if (signal.aborted) return reject(signal.reason)
    if (late) return reject(new Error('Timed out waiting for Claude Code to start the cloud session'))
    resolve({ code, said: said.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '') })
  })
})

export async function cloudFix(c: Ctx, f: Finding): Promise<StageResult> {
  try {
    await ready(AGENTS.claude)
    const all = await checkout(c.project, f.id, [], c.signal)
    if (!all.length) throw new Error(`${c.project.name} is not on GitHub, so an agent in the cloud cannot get its code`)
    const x = repoOf(f, all, c.project.config.devRepo), mark = markOf(c.run.id)
    // The session starts from the branch that is checked out, so it has to be one GitHub knows.
    git(x.dir, 'checkout', '--quiet', '-B', x.base, `origin/${x.base}`)
    if (git(x.dir, 'rev-parse', '--abbrev-ref', 'HEAD') !== x.base) throw new Error(`The branch ${x.base} could not be prepared`)
    c.log('step', `Starting an agent in the cloud for ${x.github}`)
    const { code, said } = await start(`Fix one problem in this repository and open a draft pull request against ${x.base}. Never merge it.

${told(f)}
${learned(f)}
${f.proof?.verdict === 'confirmed' ? `Checked before: ${[f.proof.steps, f.proof.saw, f.proof.code].filter(Boolean).join(' ')}` : 'Nobody has checked this yet, so find the cause in the code before you change anything.'}
${await designText(f, true)}${c.run.params.note ? `\nThe founder asked for this in particular: ${c.run.params.note}\n` : ''}
- Find the cause first. If the problem is not in this code, change nothing, open no pull request and say so.
${noTestFor(f) ? '- Add or update a test where the project has tests for that part.' : '- Before you fix it, write a test that shows the problem, run it and see it fail. Then fix the code until it passes, and keep the test in the pull request. If no test can show it, or the project has none, say why in the pull request text.'}
- Make the smallest change that really solves it. Follow the conventions of the repository.
- Do not touch CI, deployment settings, environment files or secrets.
- Run the project's own checks before you open the pull request.
- Use the branch name ${mark} if you can choose it. Write this line at the end of the pull request text in any case, because it is how the change is found: ${mark}${closes(f, x.github) && `\n- Write this line in the pull request text too: ${closes(f, x.github)}`}`, x.dir, c.signal)
    const url = sessionUrl(said)
    if (code !== 0 || !url) throw new Error(`The agent in the cloud did not start. Claude said: ${said.trim().split('\n').slice(-3).join(' ').slice(0, 300) || `nothing (code ${code})`}`)
    await findings.setFix(f.id, { result: 'cloud', branch: '', prs: [], title: '', summary: 'An agent in the cloud is working on this. Its pull request shows up here by itself.', where: '', checks: [], test: none(noTestFor(f) ?? 'An agent in the cloud makes this change, so Wurstcase cannot check it. The pull request says which test the agent wrote.'), retest: null, error: null, runId: c.run.id, at: Date.now(), cloud: { url, repo: x.repo.name, github: x.github, at: Date.now(), state: 'working' } })
    return { output: { findingId: f.id, result: 'cloud', summary: 'Handed to an agent in the cloud', url, opened: false }, cost: 0 }
  } catch (e) {
    await atomic(async () => { const now = await findings.get(f.id); if (now && !c.signal.aborted) await findings.setFix(f.id, { ...(now.fix ?? { result: 'unclear', branch: '', prs: [], title: '', summary: '', where: '', checks: [], retest: null, runId: c.run.id, at: Date.now() }), error: (e as Error).message }) })
    throw e
  } finally { if (!hasOwnWork(f.id)) forget(f.id) }
}
