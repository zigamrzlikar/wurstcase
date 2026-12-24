/** From an accepted finding to a draft pull request, and back to the persona who found it. */
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DATA_DIR } from './config.ts'
import { cloudFix } from './cloud.ts'
import { runAgent } from './agents/index.ts'
import { findings, runs } from './db.ts'
import { failedAsTest, isTestFile, none, noTestFor, testCommand, testText } from './failing.ts'
import { acceptOf } from './plan.ts'
import { winner } from './vote.ts'
import { isolatedEnv, offline } from './system.ts'
import { activePersonas } from './evidence.ts'
import { changedFiles, checkout, commit, fixRoot, publish, retestText, writeRetest, type Checkout } from './github.ts'
import { git } from './discover.ts'
import { slug } from './knowledge.ts'
import { browserFor, codeTools, emptyDir, ground, list, loginText, obj, oneOf, openProduct, setting, str, VOICE, type Ctx, type StageResult } from './stages.ts'
import { cleanCopy, removeCopies } from './testbeds/copy.ts'
import { testbedFor } from './testbeds/index.ts'
import { independent } from './items.ts'
import { isOutside, learned, told } from './told.ts'
import type { Check, Finding, Fix, Persona, Project, PullRequest, Retest, ShownBy } from './types.ts'

/** A fix never touches these: they decide what runs elsewhere, hold secrets, or need an install. */
const HANDS_OFF = /(^|\/)(\.github|\.gitlab-ci\.yml|\.circleci|\.husky|\.claude|\.mcp\.json|\.git|\.npmrc|\.env[^/]*|package\.json|package-lock\.json|yarn\.lock|pnpm-lock\.yaml|requirements[^/]*\.txt|vercel\.json|Dockerfile[^/]*)(\/|$)|\.(pem|key|p8|p12)$/
export const offLimits = (files: string[]) => files.filter(f => HANDS_OFF.test(f))

export const mine = (c: Ctx) => { const f = findings.get(Number(c.run.params.findingId)); if (!f) throw new Error('This finding no longer exists'); return f }
export const openPrs = (f: Finding) => f.fix?.prs.filter(p => p.state === 'open') ?? []

/** The project's own checks, for the packages it has. A build is a check too: it finds what types do not. */
export function checksOf(dir: string): string[] {
  if (!existsSync(join(dir, 'package.json'))) return []
  const { scripts = {} } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), has = (s: string) => typeof scripts[s] === 'string' && !/no test specified/.test(scripts[s])
  return [has('typecheck') ? 'npm run typecheck' : existsSync(join(dir, 'tsconfig.json')) ? 'npx --no-install tsc --noEmit' : '', ...['lint', 'test', 'build'].map(s => has(s) ? `npm run ${s}` : '')].filter(Boolean)
}

/** Runs in a copy, with no network and none of this computer's keys. */
const runCheck = (command: string, cwd: string, signal: AbortSignal) => new Promise<{ ok: boolean; output: string }>((resolve, reject) => {
  const child = execFile(...offline(command), {
    cwd, signal, windowsHide: true, timeout: 300_000, maxBuffer: 2e7,
    env: { ...isolatedEnv(), CI: '1', NO_COLOR: '1', NEXT_TELEMETRY_DISABLED: '1' },
  }, (e, out, err) => {
    // A sandbox that did not start also fails on the base branch. Never count that
    // as a problem the project already had, and publish an unchecked change.
    // A check that ran too long did run, so it stays a failed check.
    const broken = e && (signal.aborted || (e as NodeJS.ErrnoException).syscall?.startsWith('spawn') || (process.platform === 'win32' && e.code === 125))
    if (broken) reject(new Error(`Could not run ${command}: ${err.trim() || e.message}`))
    else resolve({ ok: !e, output: `${out}\n${err}${e?.killed ? '\nStopped: it took too long or printed too much.' : ''}`.trim().slice(-200_000) })
  })
  child.stdin?.end()
})

/** Where the installed packages of a repository are. */
const packagesOf = async (c: Ctx, x: Checkout, all: Checkout[]) => await testbedFor(c.project)?.packages?.({ code: repo => all.find(y => y.repo.name === repo)?.dir ?? '', log: c.log }, x.repo.name) ?? x.repo.path
/** The code as it is on GitHub, without this change. */
async function baseCopy(c: Ctx, x: Checkout, packages: string, under: string) {
  const head = git(x.dir, 'rev-parse', 'HEAD')
  git(x.dir, 'checkout', '--quiet', '--detach', `origin/${x.base}`)
  try { return await cleanCopy(x.dir, c.run.id, packages, [], under) } finally { git(x.dir, 'checkout', '--quiet', '--detach', head) }
}

async function check(c: Ctx, changed: Checkout[], all: Checkout[]): Promise<(Check & { output: string })[]> {
  const results: (Check & { output: string })[] = []
  for (const x of changed) {
    const commands = checksOf(x.dir)
    if (!commands.length) { results.push({ repo: x.repo.name, command: '', result: 'none', output: '' }); continue }
    const packages = await packagesOf(c, x, all)
    const after = await cleanCopy(x.dir, c.run.id, packages, [], 'after')
    let before = ''
    for (const command of commands) {
      if (c.signal.aborted) throw new Error('Cancelled')
      c.log('step', `Checking ${x.repo.name}: ${command}`)
      const { ok, output } = await runCheck(command, after, c.signal)
      if (ok) { results.push({ repo: x.repo.name, command, result: 'passed', output: '' }); continue }
      // A check that already failed says nothing about this change.
      before ||= await baseCopy(c, x, packages, 'before')
      const old = await runCheck(command, before, c.signal)
      results.push({ repo: x.repo.name, command, result: old.ok || newErrors(old.output, output).length ? 'failed' : 'failed before', output: old.ok ? output : newErrors(old.output, output).join('\n') })
    }
  }
  return results
}

/** Type errors this change added to a project that already had some. Line numbers move, so they do not count. */
export function newErrors(before: string, after: string): string[] {
  const plain = (l: string) => l.replace(/\(\d+,\d+\)/, ''), errors = (s: string) => s.split('\n').filter(l => /error TS\d+/.test(l)), old = errors(before).map(plain)
  return errors(after).filter(l => { const i = old.indexOf(plain(l)); if (i < 0) return true; old.splice(i, 1); return false })
}

const checkLine = (k: Check) => k.result === 'none' ? `- ${k.repo}: it has no checks the factory can run` : `- ${k.repo}, \`${k.command}\`: ${{ passed: 'passed', failed: 'failed', 'failed before': 'fails, and failed before this change too' }[k.result]}`
/** Closes the GitHub issue a request came from, once the change is merged in the same repository. */
export const closes = (f: Finding, github: string) => [f.origin, ...(f.also ?? []).map(a => a.origin)].flatMap(o => o?.type === 'github' && o.key.startsWith(`${github}#`) ? `Closes ${o.key}` : []).join('\n')
export const pullBody = (f: Finding, o: { summary: string; risk: string }, checks: Check[], closing = '', test?: ShownBy) => [
  // What customers wrote stays in the tool it came from.
  isOutside(f) ? `### The problem\n\n${f.work?.spec ? `What should happen: ${f.work.spec.behaviour}` : 'Described in the request itself.'}\n\nAsked for in ${f.evidence}` : `### The problem\n\n${f.detail}\n\nFound by ${f.source}. Seen at: ${f.evidence}`, `### What changed\n\n${o.summary}`, o.risk && `### Look at this first\n\n${o.risk}`,
  test && `### The test\n\n${testText(test)}`, `### Checks\n\n${checks.map(checkLine).join('\n')}`, `<!-- factory:retest -->\n### Retest\n\nNot done yet.\n<!-- /factory:retest -->`, closing, '_Written by Wurstcase. Nobody has reviewed it yet._',
].filter(Boolean).join('\n\n')

/** What people chose in the vote, for whoever builds it. The page itself is in the folder it names. */
export function designText(f: Finding, inline = false): string {
  const w = winner(f.id)
  if (!w) return ''
  const { candidate: x, dir } = w, path = x.file && join(dir, x.file), page = path && x.file!.endsWith('.html') && existsSync(path) ? readFileSync(path, 'utf8').slice(0, 40_000) : ''
  return `\nThe founder chose how it should look, "${x.title}": ${x.idea}\n${page ? `Build this design. The page below is a drawing: take its layout, order, words and look, and make it with the components, styles and real data of this project.${inline ? `\n<drawing>\n${page}\n</drawing>` : ` The drawing is ${path}. Read it first.`}` : path && !inline ? `The picture of it is ${path}. Look at it first, and build that.` : 'Build that.'}\n`
}

/** What is wrong with this test, or an empty string when it fails on the old code, as it should. */
async function onOldCode(c: Ctx, x: Checkout, all: Checkout[], t: Pick<ShownBy, 'file' | 'command'>): Promise<string> {
  const dir = join(DATA_DIR, 'work', String(c.run.id), 'old', basename(x.dir))
  if (!existsSync(dir)) await baseCopy(c, x, await packagesOf(c, x, all), 'old')
  mkdirSync(dirname(join(dir, t.file)), { recursive: true })
  copyFileSync(join(x.dir, t.file), join(dir, t.file))
  c.log('step', `Running the new test on the old code: ${t.file}`)
  const { ok, output } = await runCheck(t.command, dir, c.signal)
  if (c.signal.aborted) throw new Error('Cancelled')
  return ok ? 'It passes on the code as it is, so it does not show the problem.' : failedAsTest(output) ? '' : `It could not run:\n${output.slice(-3000)}`
}

/** Has an agent write a test that shows the problem, and runs it to see that it really fails. The test is then a commit of its own. */
async function failingTest(c: Ctx, f: Finding, all: Checkout[]): Promise<{ test: ShownBy; cost: number }> {
  const not = noTestFor(f), able = all.filter(x => testCommand(x.dir, 'x'))
  if (not) return { test: none(not), cost: 0 }
  if (!able.length) return { test: none('This project has no tests that Wurstcase can run one at a time.'), cost: 0 }
  let cost = 0, extra = '', wrong = ''
  const undo = () => { for (const x of all) { git(x.dir, 'reset', '--quiet', '--hard'); git(x.dir, 'clean', '-fdq') } }
  c.log('step', 'Writing a test that shows the problem')
  for (let round = 0; round < 2; round++) {
    const r = await runAgent<any>({
      cwd: fixRoot(f.id), tools: [...codeTools(c, isOutside(f)), 'Edit', 'Write'], signal: c.signal, onEvent: c.log,
      system: `You are a careful engineer who shows a problem with a test before anybody fixes it. You can read files and write one test file. You cannot run commands; the factory runs your test.\n${VOICE}`,
      schema: obj({
        result: { ...oneOf('written', 'cannot'), description: 'cannot: no automatic test in this project can show this problem, or the problem is not in the code' },
        repository: { type: 'string', description: 'The folder of the repository the test is in. Empty for cannot.' },
        file: { type: 'string', description: 'The path of the test file inside that repository. Empty for cannot.' },
        title: { type: 'string', description: 'A commit message of at most 65 characters for the test, starting with a verb. Empty for cannot.' },
        why: { type: 'string', description: 'For "written": what the test does and what goes wrong in it today, in 1 or 2 sentences for a pull request. The factory runs it before anybody reads this, so leave out that you did not. Say what part of the problem it does not cover, if any. For "cannot": the reason, in 1 or 2 sentences for somebody who does not read the code.' },
      }),
      prompt: `Write one test that shows this problem in "${c.project.name}". Do not fix the problem. Repositories with tests: ${able.map(x => x.repo.name).join(', ')}.

${told(f)}
${learned(f)}
${f.proof?.verdict === 'confirmed' ? `Checked before: ${[f.proof.steps, f.proof.saw, f.proof.code].filter(Boolean).join(' ')}` : ''}${extra}

- Find the cause in the code first. The test has to fail today because of this problem, and pass once it is solved in any sensible way.
- Test what a person or a caller would notice, through code that exists today. Do not check how the code is written, and do not read source files as text.
- Do not import or call something that only the fix would add.
- Write exactly one new test file, next to similar tests and in their style. Change no other file.
- If it is about how something looks, such as size, position, colour or overlap, or if only a real browser or an outside service could show it, write nothing and answer cannot. A test that proves nothing is worse than none.`,
    })
    cost += r.cost
    const o = r.output, x = able.find(y => y.repo.name === o.repository.replace(/\/$/, '')), touched = all.flatMap(y => changedFiles(y.dir).map(p => `${y.repo.name}/${p}`))
    if (o.result === 'cannot') { undo(); return { test: none(o.why), cost } }
    const command = x && testCommand(x.dir, o.file)
    if (!x || !command || !isTestFile(o.file) || touched.length !== 1 || touched[0] !== `${x.repo.name}/${o.file}` || git(x.dir, 'ls-files', '--', `:(literal)${o.file}`)) {
      undo(); wrong = 'The agent did not write exactly one new test file.'
      extra = `\n\nYour last try was undone, because it was not exactly one new test file in one of these repositories, with .test. or .spec. in its name. It changed: ${touched.join(', ') || 'nothing'}.`
      continue
    }
    const test: ShownBy = { result: 'shown', repo: x.repo.name, file: o.file, command, why: o.why }, problem = await onOldCode(c, x, all, test)
    if (!problem) { await commit(x.dir, o.title, false); c.log('note', 'The test fails on the old code, so it shows the problem.'); return { test, cost } }
    const written = readFileSync(join(x.dir, o.file), 'utf8')
    undo(); c.log('note', problem.split('\n')[0])
    wrong = problem.startsWith('It passes') ? 'The agent wrote a test, but it passed on the old code, so it was left out.' : 'The agent wrote a test, but it could not run here, so it was left out.'
    extra = `\n\nYour last try, ${o.repository}/${o.file}, was undone. ${problem}\nThis was in it:\n${written.slice(0, 12_000)}\nWrite a better one, or answer cannot.`
  }
  return { test: none(wrong), cost }
}

export async function fix(c: Ctx): Promise<StageResult> {
  const f = mine(c), again = openPrs(f), last = f.fix?.retest
  if (setting(c, 'where') === 'cloud' && !again.length) return cloudFix(c, f)
  let cost = 0
  try {
    if (f.fix?.error) findings.setFix(f.id, { ...f.fix, error: null })
    c.log('step', again.length ? 'Getting the branch of the open pull request' : 'Getting the newest code from GitHub')
    const all = await checkout(c.project, f.id, again, c.signal)
    if (!all.length) throw new Error(`${c.project.name} is not on GitHub, so there is nowhere to open a pull request`)
    for (const x of all) if (x.kept) c.log('note', `${x.repo.name} held changes that are not on GitHub. They are on the branch ${x.kept} in ${x.dir}.`)
    const design = winner(f.id)
    const wrote = again.length ? null : await failingTest(c, f, all), origins = new Map(all.map(x => [x.dir, `origin/${x.base}`]))
    cost += wrote?.cost ?? 0
    // A later change keeps the test it already has.
    const kept = wrote?.test ?? f.fix?.test, home = kept?.result === 'shown' ? all.find(x => x.repo.name === kept.repo && existsSync(join(x.dir, kept.file))) : undefined
    const shown = home && kept, test = kept?.result === 'shown' && !shown ? none('The test that showed it was taken out of the pull request.') : kept
    const start = new Map(all.map(x => [x.dir, git(x.dir, 'rev-parse', 'HEAD')]))
    const ask = async (extra: string) => {
      const r = await runAgent<any>({
        cwd: fixRoot(f.id), tools: [...codeTools(c, isOutside(f)), 'Edit', 'Write'], ...(design && { addDirs: [design.dir] }), signal: c.signal, onEvent: c.log,
        system: `You are a careful engineer making one small fix in somebody else's product. You can read and edit files. You cannot run commands; the factory runs the project's checks after you.\n${VOICE}`,
        schema: obj({
          result: oneOf('changed', 'not_there', 'too_big', 'unclear'),
          title: { type: 'string', description: 'What the change does, as a pull request title of at most 65 characters, starting with a verb' },
          summary: { type: 'string', description: 'For "changed": what is different for the person using it, and how it was done, in 2 to 5 sentences. Leave out what you could not run. Otherwise: why there is no change, and what is needed.' },
          where: { type: 'string', description: 'The file and line of the cause, such as src/app/page.tsx:120' },
          risk: { type: 'string', description: 'What the reviewer should look at first, or a choice you made for the founder. Empty if nothing.' },
        }),
        prompt: `Fix this problem in "${c.project.name}". Each folder here is one repository: ${all.map(x => x.repo.name).join(', ')}.

${told(f)}
${learned(f)}
${f.proof?.verdict === 'confirmed' ? `Checked before: ${[f.proof.steps, f.proof.saw, f.proof.code].filter(Boolean).join(' ')}` : 'Nobody has checked this yet, so find the cause in the code before you change anything.'}
${designText(f)}${shown ? `\nThis test is already in the code: ${shown.repo}/${shown.file}. ${shown.why} It fails without the fix. Make it pass by solving the cause, and leave the test as it is.\n` : ''}${extra}

- Find the cause first. If the code here does not have this problem, change nothing and answer not_there. Your copy is what is on GitHub, which can be older than what was tested.
- Make the smallest change that really solves it for the person who met it. Hiding the symptom, faking a result or removing the feature is not a fix.
- Follow the conventions in the repository, including its AGENTS.md or CLAUDE.md for code style. Reuse what is there. Add or update a test where the project has tests for that part.
- Do not touch package files, lock files, environment files, CI or deployment settings. If the fix needs one of them, a new service, or a product decision only the founder can make, change nothing and answer too_big.
- If you cannot tell what is wrong, change nothing and answer unclear.`,
      })
      cost += r.cost
      return r.output
    }
    let o = await ask(again.length ? `\nThis was fixed once already, and the change is in the code you see. ${last ? `The person who tried it again said: ${last.saw} Steps: ${last.steps}${last.broke.length ? ` New problems: ${last.broke.join('; ')}` : ''}` : ''}\nImprove that change.` : '')
    const touched = () => all.filter(x => changedFiles(x.dir).length)
    const guard = () => { const bad = all.flatMap(x => offLimits(changedFiles(x.dir)).map(p => `${x.repo.name}/${p}`)); if (bad.length) throw new Error(`The fix changed files it may not touch: ${bad.join(', ')}`) }
    if (shown && home && changedFiles(home.dir).includes(shown.file)) { git(home.dir, 'checkout', '--quiet', 'HEAD', '--', `:(literal)${shown.file}`); c.log('note', 'The fix changed the test that shows the problem, so the test was put back.') }
    const changed = touched()
    if (o.result !== 'changed' || !changed.length) {
      const result = o.result === 'changed' ? 'unclear' : o.result
      const left: Fix = { ...(again.length ? f.fix! : { branch: '', prs: [], checks: [], retest: null }), result, title: o.title, summary: o.summary, where: o.where, runId: c.run.id, at: Date.now(), error: null }
      findings.setFix(f.id, left)
      if (!again.length) for (const x of all) git(x.dir, 'reset', '--quiet', '--hard', origins.get(x.dir)!)
      return { output: { findingId: f.id, result, summary: o.summary, opened: false }, cost }
    }
    guard()
    for (const x of changed) await commit(x.dir, o.title, false)
    if (home && !changed.includes(home)) changed.push(home)
    /** Empty when the test fails without the change and passes with it. */
    const unproven = async () => {
      if (!shown || !home) return ''
      const old = await onOldCode(c, home, all, shown)
      if (old) return old
      c.log('step', `Running the new test on the change: ${shown.file}`)
      const { ok, output } = await runCheck(shown.command, join(DATA_DIR, 'work', String(c.run.id), 'after', basename(home.dir)), c.signal)
      if (c.signal.aborted) throw new Error('Cancelled')
      return ok ? '' : `It still fails with your change:\n${output.slice(-3000)}`
    }
    let checks = await check(c, changed, all), doubt = await unproven()
    const broken = () => checks.filter(k => k.result === 'failed')
    if (broken().length || doubt) {
      c.log('note', doubt ? 'The test does not pass with the change yet, so it goes back once to be repaired.' : 'The change broke a check, so it goes back once to be repaired.')
      const first = o
      o = await ask(`\nYour change is already in the code.${broken().length ? ` It broke these checks, which passed before. Repair it. Do not weaken the checks.\n${broken().map(k => `${k.repo}, ${k.command}:\n${k.output.slice(-3000)}`).join('\n\n')}` : ''}${doubt ? `\nAbout the test ${shown!.file}: ${doubt}\nRepair the fix. Only if the test itself is wrong may you correct it this once: it has to keep failing on the old code because of this problem.` : ''}`)
      if (o.result !== 'changed') o = { ...first, risk: o.summary }
      guard()
      for (const x of touched()) {
        if (!changed.includes(x)) changed.push(x)
        await commit(x.dir, o.title, git(x.dir, 'rev-parse', 'HEAD') !== start.get(x.dir))
      }
      checks = await check(c, changed, all); doubt = await unproven()
      if (doubt) throw new Error(`No pull request was opened, because ${doubt.startsWith('It still') ? `the test that shows the problem, ${shown!.file}, still fails` : `the test ${shown!.file} no longer shows the problem`}`)
      if (broken().length) throw new Error(`No pull request was opened, because the change breaks ${broken().map(k => `${k.command} in ${k.repo}`).join(' and ')}`)
    }
    const branch = again[0]?.branch ?? `factory/${f.id}-${slug(o.title).slice(0, 40).replace(/-$/, '')}${f.fix?.prs.length ? `-${c.run.id}` : ''}`
    const known = checks.map(({ output, ...k }) => k), prs: PullRequest[] = [...again]
    const save = () => findings.setFix(f.id, { result: 'opened', branch, prs: [...prs], title: again.length ? f.fix!.title : o.title, summary: again.length ? `${f.fix!.summary}\n\nThen: ${o.summary}` : o.summary, where: o.where, checks: known, ...(test && { test }), retest: null, runId: c.run.id, at: Date.now(), error: null })
    for (const x of changed) {
      c.log('step', `Opening a draft pull request in ${x.github}`)
      const files = git(x.dir, 'diff', '--name-only', `origin/${x.base}...HEAD`).split('\n').filter(Boolean)
      const pr: PullRequest = { repo: x.repo.name, github: x.github, branch, base: x.base, commit: git(x.dir, 'rev-parse', 'HEAD'), files, ...await publish(x, branch, o.title, pullBody(f, o, known, closes(f, x.github), test), c.signal) }
      const at = prs.findIndex(p => p.repo === pr.repo); if (at < 0) prs.push(pr); else prs[at] = pr
      // Saved after each one, so a failure in the second repository does not lose the first.
      save()
    }
    for (const p of again) await writeRetest(p, '### Retest\n\nNot tried again yet since the last change.', o.summary).catch(e => c.log('blocked', `The pull request text was not updated: ${e.message}`))
    return { output: { findingId: f.id, result: 'opened', summary: o.summary, prs: prs.map(p => p.url), opened: true, ...(test && { test }) }, cost }
  } catch (e) {
    const err = e as Error & { cost?: number }, now = findings.get(f.id)
    if (now && !c.signal.aborted) findings.setFix(f.id, { ...(now.fix ?? { result: 'unclear', branch: '', prs: [], title: '', summary: '', where: '', checks: [], retest: null, runId: c.run.id, at: Date.now() }), error: err.message })
    throw Object.assign(err, { cost: cost + (err.cost ?? 0) })
  } finally { removeCopies(c.run.id) }
}

/** The persona who met the problem, on the same account. A finding from code or research goes to the person it fits best. */
export function whoFound(p: Project, f: Finding): { who: Persona; tier: string | undefined; same: boolean } | null {
  const r = runs.get(f.runId), tiers = testbedFor(p)?.tiers ?? []
  if (r?.kind === 'persona' && r.output?.persona) return { who: r.output.persona, tier: tiers.find(t => t.label === r.output.account)?.id ?? r.params.tier ?? r.output.persona.tier, same: true }
  const all = activePersonas(p.config.personas), who = all.find(x => f.pain && x.pains?.includes(f.pain.id)) ?? all[0]
  return who ? { who, tier: who.tier, same: false } : null
}

/** "Fixed" needs steps and a picture that exists. */
export function judgeRetest(o: any, shots: string): Pick<Retest, 'verdict' | 'steps' | 'saw' | 'shot' | 'broke'> {
  const shot = /^\d+\.jpg$/.test(o.screenshot ?? '') && existsSync(join(shots, o.screenshot)) ? o.screenshot : null
  const verdict = o.verdict === 'fixed' && (!o.steps.trim() || !shot) ? 'could_not_tell' : o.verdict
  // Somebody who could not get there cannot say what the change broke.
  return { verdict, steps: o.steps, saw: o.saw, shot, broke: verdict === 'could_not_tell' ? [] : o.broke }
}

export const NO_PAGE = 'This product has no web page the factory can open, so nobody could use the changed version. Try it yourself before you merge.'
export async function retest(c: Ctx): Promise<StageResult> {
  const f = mine(c), prs = openPrs(f)
  if (!f.fix || !prs.length) throw new Error('There is no open pull request to try')
  const who1 = setting(c, 'who') === 'other' ? independent(c.project, f) : null, found = who1 ? { who: who1, tier: who1.tier, same: false } : whoFound(c.project, f)
  if (!found) throw new Error('This project has no personas yet. Run the analysis first.')
  const { who, tier, same } = found
  c.log('step', 'Getting the changed code from GitHub')
  const all = await checkout(c.project, f.id, prs, c.signal), commits = prs.map(p => git(all.find(x => x.repo.name === p.repo)!.dir, 'rev-parse', 'HEAD'))
  const open = await openProduct(c, tier, who.name, Math.max(0, c.project.config.personas.findIndex(p => p.id === who.id)), repo => all.find(x => x.repo.name === repo)?.dir)
  const finish = async (result: Retest, cost: number): Promise<StageResult> => {
    const now = findings.get(f.id)
    if (now?.fix) findings.setFix(f.id, { ...now.fix, retest: result })
    for (const p of prs) await writeRetest(p, retestText(result)).catch(e => c.log('blocked', `The result was not added to the pull request: ${e.message}`))
    return { output: { findingId: f.id, ...result }, cost }
  }
  if (!open) return finish({ verdict: 'could_not_tell', who: `${who.name}, ${who.role}`, same, steps: '', saw: NO_PAGE, shot: null, broke: [], commits, runId: c.run.id, at: Date.now() }, 0)
  try {
    c.log('step', `Opening ${open.visit.url} as ${who.name}`)
    const { output, cost } = await runAgent<any>({
      cwd: emptyDir(), tools: [], signal: c.signal, onEvent: (type, text) => c.log(type, open.hide(text)), mcp: browserFor(c, open, who.device),
      system: `You play one specific person who comes back to a product to see whether a problem is gone. You are fair and hard to convince: you say what you see, not what you hope.\n${VOICE}`,
      schema: obj({
        verdict: { ...oneOf('fixed', 'still_there', 'could_not_tell'), description: 'fixed only if you went through the same steps and the problem did not happen. still_there if any of it did.' },
        steps: { type: 'string', description: 'What you did, so somebody else can repeat it' }, saw: { type: 'string', description: 'What happened this time, in 1 to 3 sentences' },
        screenshot: { type: 'string', description: 'The file name of the screenshot that shows it best, such as 3.jpg' },
        broke: { ...list(str, 4), description: 'Things close to the change that look broken now. Empty if none.' },
      }),
      prompt: `You are ${who.name}, ${who.role}. ${who.context}
Device: ${who.device}. Patience: ${who.patience}.

${same ? 'Last time you used this product, you ran into this:' : 'Somebody reported this about the product, and you check it for them:'}
${told(f)}
${f.work?.spec ? `What should happen now: ${f.work.spec.behaviour}\n` : ''}${acceptOf(f).length ? `It is done when:\n${acceptOf(f).map(a => `- ${a}`).join('\n')}\n` : ''}${f.proof?.steps ? `How it was repeated since: ${f.proof.steps}` : ''}

Somebody says it was changed. Open / in the browser, go through the same steps, and find out whether the problem is gone. Then use the parts right around it for a moment, to see that they still work. Take a screenshot of the place where it happened. Stop after about 25 actions.
${loginText(open)}${open.account ? 'Sign in only if the problem was met signed in, or if you need to. Never write the password in your report.' : ''}
${ground(c, open)}`,
    })
    const o = JSON.parse(open.hide(JSON.stringify(output)))
    const result: Retest = { ...judgeRetest(o, join(DATA_DIR, 'shots', String(c.run.id))), who: `${who.name}, ${who.role}${open.account ? ` (${open.account})` : ''}`, same, commits, runId: c.run.id, at: Date.now() }
    return await finish(result, cost)
  } finally { open.visit.stop() }
}
