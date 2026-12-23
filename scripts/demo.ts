/** A factory with three made-up projects, to look around in without an agent. Nothing runs here, and nothing is kept: `npm run demo`. */
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Finding, Fix, Persona, Plan, Proof, RunKind, StepState, Workflow } from '../server/types.ts'

const dir = mkdtempSync(join(tmpdir(), 'wurstcase-demo-'))
process.env.FACTORY_DATA = join(dir, 'data')
process.env.FACTORY_PORT ??= '4401'
// Keeps secrets in memory, so the demo never opens your keychain.
process.env.FACTORY_QUIET = '1'
// A button you press adds a job to the queue, and no agent starts.
process.env.FACTORY_DEMO = '1'
const { defaultConfig, findings, flows, projects, runs, settings } = await import('../server/db.ts')
const { PRESETS, withPreset } = await import('../server/presets.ts')
const { suggest } = await import('../server/workflow.ts')
const { PORT } = await import('../server/config.ts')
const { server } = await import('../server/index.ts')

const db = new DatabaseSync(join(dir, 'data/factory.db')), MIN = 60_000, HOUR = 60 * MIN, now = Date.now()
settings.set({ ready: true, schedulerOn: false, concurrency: 3, folders: [dir], model: 'sonnet', build: { agent: '', model: 'opus', effort: 'high' } })

function project(id: string, name: string, days: number, personas: Persona[], icon: string, more = {}) {
  const path = join(dir, 'projects', id)
  mkdirSync(join(path, 'public'), { recursive: true })
  writeFileSync(join(path, 'public/favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${icon}</svg>`)
  execFileSync('git', ['init', '-q', path])
  execFileSync('git', ['-C', path, 'remote', 'add', 'origin', `https://github.com/example/${id}.git`])
  projects.insert({ id, name, repos: [{ name: id, path }], paused: false, createdAt: now - days * 24 * HOUR, config: { ...defaultConfig(), devCommand: 'npm run dev', devRepo: id, personas, ...more } })
}
/** A job that ended `ago` minutes ago and took `took` minutes. One without a result is still running. */
function job(projectId: string, kind: RunKind, ago: number, took: number, output: unknown, params = {}, shots: string[] = [], log: string[] = []) {
  const { id } = runs.insert(projectId, kind, 'manual', params)
  runs.start(id)
  for (const text of log) runs.log(id, 'step', text)
  if (output) runs.finish(id, 'done', { output })
  const end = now - ago * MIN
  db.prepare('UPDATE runs SET created_at = ?, started_at = ?, finished_at = ? WHERE id = ?').run(end - took * MIN, end - took * MIN, output ? end : null, id)
  if (shots.length) mkdirSync(join(dir, 'data/shots', String(id)), { recursive: true })
  shots.forEach((s, i) => copyFileSync(join(import.meta.dirname, 'demo', `${s}.jpg`), join(dir, 'data/shots', String(id), `${i + 1}.jpg`)))
  return id
}
type Told = Pick<Finding, 'title' | 'detail' | 'suggestion' | 'severity' | 'effort'> & { evidence?: string }
const add = (projectId: string, run: number, source: string, kind: string, f: Told) => findings.add(projectId, run, [{ evidence: '', ...f, source, kind }])[0]
const ask = (projectId: string, run: number, type: 'github' | 'linear', key: string, kind: string, people: number, title: string, detail: string) =>
  findings.take(projectId, run, { source: type === 'github' ? 'GitHub' : 'Linear', kind, title, detail, evidence: '', suggestion: '', severity: people > 4 ? 'high' : 'medium', effort: 'M' }, { feed: null, type, name: type === 'github' ? 'GitHub' : 'Linear', key, url: null, state: 'open', at: now, people }).id
const prove = (id: number, run: number, harm: Proof['harm'], reach: Proof['reach'], saw: string) => findings.setProof(id, { verdict: 'confirmed', harm, reach, steps: 'Repeated the steps in a fresh browser.', saw, code: '', duplicateOf: null, runId: run, at: now })
const plan = (id: number, run: number, p: Pick<Plan, 'approach' | 'steps' | 'accept' | 'files' | 'size' | 'ok' | 'why'> & Partial<Plan>) => findings.setWork(id, { tries: [], spec: null, review: null, compare: null, plan: { touches: [], question: '', runId: run, at: now, ...p } })
const person = (id: string, name: string, role: string, goal: string, device: Persona['device'], patience: Persona['patience'] = 'medium'): Persona => ({ id, name, role, goal, context: '', device, patience })
/** One trip through a workflow. Steps that are not named have not begun. */
const trip = (projectId: string, workflow: Workflow, state: Record<string, Partial<StepState>>, ago: number, going = true) => {
  const all = Object.fromEntries(workflow.steps.map(s => [s.id, { status: 'waiting', runs: [], round: 0, ...state[s.id] } as StepState]))
  const f = flows.insert({ projectId, workflow, suggested: false, state: all, trigger: 'manual' })
  if (!going) flows.save({ ...f, status: 'done', finishedAt: now - ago * MIN + 40 * MIN })
  db.prepare('UPDATE flows SET created_at = ? WHERE id = ?').run(now - ago * MIN, f.id)
}
const done = (...ids: number[]): Partial<StepState> => ({ status: 'done', runs: ids, round: 1 })
const index = (name: string, files: number, stack: string[]) => ({ repos: [{ name, path: name, branch: 'main', head: '4f1c2ab', lastCommit: new Date(now - 5 * HOUR).toISOString(), commits30d: 38, uncommitted: 0, files, languages: [{ name: 'TypeScript', files: Math.round(files * .8) }, { name: 'CSS', files: Math.round(files * .1) }], stack, scripts: { dev: 'vite', test: 'vitest' }, tests: 24, docs: ['README.md'], ci: true, envNames: [], routes: ['/', '/basket', '/checkout'], largest: [], recent: ['Show pick-up times on the first page'] }] })
const feature = (name: string, state: string) => ({ name, state, evidence: '' })
const core = (name: string, state: string, why: string) => ({ name, state, why, evidence: '' })
const rival = (name: string, summary: string, pricing: string) => ({ name, url: 'https://example.com', summary, audience: 'Small bakeries', pricing, strengths: ['Quick to set up'], weaknesses: ['No reminder before pick-up'], sources: ['https://example.com'] })

// ---- Crumbline: close to launch, with agents building
const nina = person('nina', 'Nina', 'Commuter who buys bread on the way to work', 'Order a sourdough for tomorrow at 7:30', 'desktop', 'low'), oskar = person('oskar', 'Oskar', 'Father ordering for a birthday', 'Order twenty buns for Saturday', 'mobile'), ruth = person('ruth', 'Ruth', 'Baker who runs the shop', 'See what to bake tonight', 'desktop', 'high')
const suits = { surface: 'web', early: false, evidence: false, tiers: [] }, line = withPreset(suggest(suits).workflow, PRESETS.find(p => p.id === 'approve')!, suits)
project('crumbline', 'Crumbline', 21, [nina, oskar, ruth], '<rect width="64" height="64" rx="16" fill="#8a3b12"/><path d="M12 42c-2-16 8-24 20-24s22 8 20 24c-1 5-39 5-40 0Z" fill="#f3c877"/><path d="M24 27q3 7 0 14M33 25q3 8 0 16M42 27q3 7 0 14" stroke="#8a3b12" stroke-width="3" fill="none" stroke-linecap="round"/>', { workflow: line })
const c = 'crumbline'
const cIndex = job(c, 'index', 96, .1, index(c, 214, ['React', 'Vite', 'Hono', 'SQLite']))
const cRead = job(c, 'analyse', 88, 7, {
  oneLiner: 'Order bread from your local bakery tonight and pick it up tomorrow morning.', surface: 'web', idea: { promise: 'Nobody leaves the bakery without the bread they came for', basis: 'README and first page' },
  core: [core('Order for a pick-up time', 'working', 'It is the whole idea'), core('Pay online', 'working', 'The bakery bakes only what is paid'), core('Baking list for the morning', 'working', 'The baker needs to know what to make'), core('Reminder before pick-up', 'partial', 'Orders that nobody collects are waste')],
  stage: 'beta', stageWhy: 'Two bakeries use it, and payments are live.', audience: ['Commuters', 'Small bakeries'],
  features: [feature('Bread and pastry list', 'working'), feature('Basket', 'working'), feature('Pick-up times', 'working'), feature('Payments', 'working'), feature('Baking list', 'working'), feature('Reminder', 'partial'), feature('Large orders', 'stub')],
  architecture: 'One web app and one small server with a database.', strengths: ['The order takes less than a minute', 'The baking list prints on one page'], risks: [{ title: 'A pick-up time can be sold twice', why: 'The time is checked before the payment and not again after it', evidence: 'server/slots.ts:48' }],
  readiness: { score: 74, reason: 'The main path works, but two people can pay for the same pick-up time.', blockers: ['Times are not held during checkout', 'No reminder before pick-up'] }, category: 'Pre-orders for bakeries', personas: [nina, oskar, ruth] })
const cDoc = job(c, 'document', 84, 4, { description: 'Pre-orders for bakeries', markdown: `# Crumbline\n\nCrumbline lets people order bread in the evening and pick it up the next morning.\n\n## How an order works\n\n1. Somebody chooses bread and a pick-up time.\n2. They pay.\n3. The bakery sees the order on its baking list at 3:00.\n\n${'The baker prints one list for the morning. '.repeat(30)}`, openQuestions: ['What happens to orders nobody collects?'], savedTo: '' })
const cPlan = job(c, 'plan', 79, 5, { goal: 'Ten bakeries that take orders every day', positioning: 'The evening order for the bakery around the corner', firstUsers: 'Bakeries that sell out before nine', phases: [{ name: 'Make orders reliable', outcome: 'Nobody pays for a time that is gone', tasks: [{ title: 'Hold a time during checkout', detail: 'Keep it for ten minutes.', done: 'Two people cannot buy the same time', priority: 'high', effort: 'M' }, { title: 'Remind people before pick-up', detail: 'One message at 7:00.', done: 'The message arrives', priority: 'high', effort: 'S' }] }, { name: 'Open to ten bakeries', outcome: 'A bakery can start by itself', tasks: [{ title: 'Write the welcome guide', detail: 'One page.', done: 'A baker sets up a shop alone', priority: 'medium', effort: 'S' }] }], notNow: ['Delivery'], risks: [{ risk: 'Bakers have no time at night', response: 'Keep the list to one page' }], markdown: '# Launch plan', savedTo: '' })
const step = (did: string, saw: string, n: number) => ({ did, saw, screenshot: `${n}.jpg` })
const cNina = job(c, 'persona', 61, 6, { outcome: 'gave up', story: 'I found the sourdough at once and liked that it told me when it is ready. When I went to pay, my time was gone and so was my basket. I would have bought it at the station instead.', wouldReturn: false, wouldPay: 'I would pay for bread, if my time stays mine while I type.', complaints: [], liked: ['The first page says what it does', 'Prices are where I look'],
  steps: [step('Opened the first page', 'Six kinds of bread, with prices and when they are ready', 1), step('Put a sourdough and two croissants in the basket', 'The total and my pick-up time', 2), step('Filled in the checkout', '"This time is no longer free."', 3), step('Went back to choose another time', 'My basket was empty', 4)], persona: nina, mode: 'local', url: 'http://localhost:5173' }, { personaId: 'nina', step: 'persona' }, ['crumb1', 'crumb2', 'crumb3', 'crumb4'])
const cOskar = job(c, 'persona', 55, 5, { outcome: 'partly', story: 'Twenty buns meant pressing plus twenty times. I got there, but I did not know if the bakery can make that many.', wouldReturn: true, wouldPay: 'Yes, if somebody confirms large orders.', complaints: [], liked: ['Paying was quick'], steps: [step('Opened the first page', 'The list of bread', 1), step('Added twenty buns', 'One press for each bun', 2)], persona: oskar, mode: 'local', url: 'http://localhost:5173' }, { personaId: 'oskar', step: 'persona' }, ['crumb1', 'crumb2'])
const cRuth = job(c, 'persona', 49, 5, { outcome: 'achieved', story: 'The list for tomorrow was one click away and fits on one page.', wouldReturn: true, wouldPay: 'I pay already.', complaints: [], liked: ['The printed list'], steps: [step('Opened the shop', 'Today\'s bread', 1)], persona: ruth, mode: 'local', url: 'http://localhost:5173' }, { personaId: 'ruth', step: 'persona' }, ['crumb1'])
const cRivals = job(c, 'competitors', 44, 9, { market: 'Pre-order tools for food shops', competitors: [rival('Crustdesk', 'Orders and tills for bakery chains', '€49 a month'), rival('Bunbook', 'A simple order form', 'Free, 3% of each order'), rival('Ovenlist', 'Baking lists for the night shift', '€19 a month')], tableStakes: [{ feature: 'Order for a pick-up time', have: 'yes', rivals: ['Crustdesk', 'Bunbook'] }, { feature: 'Reminder before pick-up', have: 'partly', rivals: ['Crustdesk', 'Bunbook'] }, { feature: 'Repeat the last order', have: 'no', rivals: ['Bunbook'] }], gaps: ['Repeat the last order'], advantage: 'The only one that prints the baking list for the night' })
const needs = ['See when the bread is ready', 'Finish an order in a minute', 'Keep the time I chose', 'Know the order arrived', 'Order the same again'].map((need, i) => ({ need, result: ['met', 'met', 'missing', 'met', 'partly'][i], saw: '', screenshot: '1.jpg' }))
const brief = { category: 'Food', productType: 'A shop for one errand', moment: 'In the evening, on the sofa', experience: 'Quick and warm', needs: needs.map(n => ({ need: n.need, why: '', seenIn: '' })), look: 'Warm and plain', references: [], runId: 0, at: now }
const cUx = job(c, 'ux', 33, 8, { verdict: 'partly fits', headline: 'Quick to order, easy to lose', needs, steps: [], shorter: 'Remember the last order.', keep: ['Ready times on every card'], brief }, { step: 'ux' }, ['crumb1'])
const cLook = job(c, 'visual', 26, 6, { verdict: 'distinctive', headline: 'Warm, clear and its own', madeByAi: { level: 'no signs', why: 'The drawings and words belong to a bakery.', signs: [] }, scores: [{ area: 'Hierarchy', score: 4, why: '' }, { area: 'Type', score: 4, why: '' }, { area: 'Colour', score: 3, why: '' }], direction: 'Keep the paper tone and let the bread be the picture.', keep: ['The drawings'], screens: [{ page: 'First page', screenshot: '1.jpg', note: '' }], brief }, { step: 'visual' }, ['crumb1'])
const cCheck = job(c, 'ask', 18, 4, { headline: 'Two things to fix before launch day', report: 'The error page has no way back, and no backup of the orders is made.', title: 'Final launch check' }, { step: 'check' })
const N = 'Nina, Commuter who buys bread on the way to work', O = 'Oskar, Father ordering for a birthday'
const held = add(c, cNina, N, 'bug', { title: 'A pick-up time can be taken while you pay', detail: 'Nina chose 7:30 and lost it while filling in the checkout.', suggestion: 'Hold the time for ten minutes once somebody starts to pay.', severity: 'high', effort: 'M', evidence: 'Step 3: "This time is no longer free."' })
const lost = add(c, cNina, N, 'bug', { title: 'The basket is empty after an error', detail: 'When the time is gone, the basket is gone too.', suggestion: 'Keep the basket and offer the next free time.', severity: 'high', effort: 'S', evidence: 'Step 4: "Your basket is empty"' })
const many = add(c, cOskar, O, 'ux', { title: 'Large orders need one press for each bun', detail: 'Twenty buns are twenty presses.', suggestion: 'Let people type the number.', severity: 'medium', effort: 'S' })
const back = add(c, cCheck, 'Final launch check', 'gap', { title: 'The error page has no way back', detail: 'It only says that something went wrong.', suggestion: 'Add a link to the bakery.', severity: 'low', effort: 'S' })
const remind = add(c, cRead, 'Code analysis', 'feature', { title: 'Remind people before pick-up', detail: 'The message is written, but nothing sends it.', suggestion: 'Send it at 7:00 on the day.', severity: 'medium', effort: 'S' })
const again = add(c, cRivals, 'Competitor analysis', 'feature', { title: 'Repeat the last order with one press', detail: 'Most people buy the same bread every week.', suggestion: 'Show the last order on the first page.', severity: 'medium', effort: 'S' })
add(c, cRivals, 'Competitor analysis', 'gap', { title: 'Say what is in the bread', detail: 'Two rivals list allergens.', suggestion: 'Add a line to each card.', severity: 'high', effort: 'M' })
add(c, cLook, 'Visual design review', 'ui', { title: 'Ready times are hard to read on a phone', detail: 'They are small and light.', suggestion: 'Use the size of the price.', severity: 'low', effort: 'S' })
prove(held, cNina, 'money', 'some', 'Two people paid for 7:30, and one got an error after paying.')
prove(lost, cNina, 'blocked', 'some', 'The basket was empty after the error.')
prove(many, cOskar, 'slowed', 'few', 'Twenty presses for twenty buns.')
const cPick = job(c, 'pick', 15, 1, { ids: [held, lost, many, remind] }, { step: 'pick' })
ask(c, cPick, 'github', '#41', 'feature', 6, 'Order for the whole week at once', 'I buy the same loaf every morning. Let me choose the days.')
ask(c, cPick, 'linear', 'BAKE-12', 'bug', 1, 'The baking list prints twice', 'It happens when I open it from my phone.')
for (const id of [held, lost, many, back, again, remind]) findings.setStatus(id, 'accepted')
const pull = (id: number, number: number, state: 'open' | 'merged', title: string, summary: string, files: string[], saw: string): Fix => ({ result: 'opened', branch: `factory/${id}`, title, summary, where: files[0], error: null, runId: cPick, at: now - 9 * MIN,
  prs: [{ repo: c, github: `example/${c}`, number, url: `https://github.com/example/${c}/pull/${number}`, branch: `factory/${id}`, base: 'main', commit: '9b2e417', files, state }],
  checks: ['typecheck', 'test', 'build'].map(x => ({ repo: c, command: `npm run ${x}`, result: 'passed' as const })), retest: { verdict: 'fixed', who: 'Nina', same: true, steps: 'Started to pay and let the time run out.', saw, shot: '2.jpg', broke: [], commits: ['9b2e417'], runId: cNina, at: now - 6 * MIN } })
findings.setFix(lost, pull(lost, 57, 'open', 'Keep the basket when a time is gone', 'The basket stays, and the next free time is offered.', ['web/src/Checkout.tsx', 'web/src/basket.ts'], 'The basket was still there, with 7:45 as the next free time.'))
findings.setFix(back, pull(back, 52, 'merged', 'Give the error page a way back', 'The page links to the bakery.', ['web/src/Error.tsx'], 'The link led back to the bread.'))
plan(again, cPick, { approach: 'Save the last paid order in the browser and show it above the list, with one button that fills the basket.', steps: ['Store the last order after a payment', 'Show it above the list', 'Fill the basket and choose the next free time'], accept: ['One press fills the basket', 'Bread that is sold out is left out and named'], files: ['web/src/Home.tsx', 'web/src/basket.ts', 'web/src/last-order.ts'], size: 'M', ok: null, why: 'It is a medium job', question: 'Should it also remember the pick-up time?' })
const cLost = job(c, 'fix', 9, 5, { findingId: lost, result: 'opened', summary: '', prs: [], opened: true }, { findingId: lost, step: 'fix' })
const cHeld = job(c, 'fix', 0, 4, null, { findingId: held, step: 'fix' }, [], ['Read server/slots.ts', 'Wrote a test that buys one time twice', 'Edit server/slots.ts: hold a time for ten minutes'])
const cRemind = runs.insert(c, 'fix', 'manual', { findingId: remind, step: 'fix' }).id // Waits: a project has one job at a time
trip(c, line, { index: done(cIndex), changed: { ...done(), answer: 'Yes', why: 'The code changed since the last analysis' }, analyse: done(cRead), document: done(cDoc), plan: done(cPlan), persona: done(cNina, cOskar, cRuth), competitors: done(cRivals), ux: done(cUx), visual: done(cLook), ready: { ...done(), answer: 'Yes', why: 'Launch readiness is 74%' }, check: done(cCheck), pick: done(cPick), approve: done(), fix: { status: 'running', runs: [cLost, cHeld, cRemind], round: 1 } }, 97)

// ---- Mossbook: a persona is using it now
const theo = person('theo', 'Theo', 'Forgets to water the plants', 'Find out which plant needs water today', 'desktop', 'low'), imani = person('imani', 'Imani', 'Neighbour who waters while they travel', 'See what to do this week', 'mobile'), m = 'mossbook'
project(m, 'Mossbook', 12, [theo, imani], '<rect width="64" height="64" rx="16" fill="#1f3b2a"/><path d="M32 50C10 42 14 20 32 12c18 8 22 30 0 38Z" fill="#8fc98a"/><path d="M32 50V24" stroke="#1f3b2a" stroke-width="3"/>')
const moss = suggest(suits).workflow
const mIndex = job(m, 'index', 31, .1, index(m, 128, ['SvelteKit', 'SQLite']))
const mRead = job(m, 'analyse', 24, 6, { oneLiner: 'A diary for your plants that tells you who is thirsty.', surface: 'web', idea: { promise: 'No plant dies because you forgot it', basis: 'README' }, core: [core('List of plants', 'working', ''), core('When to water', 'working', ''), core('Share with a neighbour', 'working', ''), core('Reminder', 'partial', '')], stage: 'beta', stageWhy: 'Used by forty people.', audience: ['People with too many plants'], features: [feature('Plants', 'working'), feature('Watering days', 'working'), feature('Diary', 'working'), feature('Neighbours', 'partial'), feature('Reminder', 'partial')], architecture: 'One web app.', strengths: ['Clear first page'], risks: [], readiness: { score: 58, reason: 'Reminders do not arrive yet.', blockers: ['Reminders'] }, category: 'Plant care', personas: [theo, imani] })
const mDoc = job(m, 'document', 20, 3, { description: '', markdown: `# Mossbook\n\n${'A diary for plants. '.repeat(90)}`, openQuestions: [], savedTo: '' })
const mPlan = job(m, 'plan', 15, 4, { goal: 'A hundred people who water on time', positioning: '', firstUsers: '', phases: [{ name: 'Reminders', outcome: 'They arrive', tasks: [1, 2, 3].map(n => ({ title: `Task ${n}`, detail: '', done: '', priority: 'high', effort: 'S' })) }, { name: 'Neighbours', outcome: '', tasks: [1, 2].map(n => ({ title: `Task ${n}`, detail: '', done: '', priority: 'medium', effort: 'M' })) }], notNow: [], risks: [], markdown: '# Plan', savedTo: '' })
job(m, 'persona', 8, 5, { outcome: 'achieved', story: 'Three plants were thirsty and it said so in the first line.', wouldReturn: true, wouldPay: 'Two euros a month.', complaints: [], liked: ['The first line'], steps: [step('Opened my plants', 'Three plants are thirsty', 1)], persona: theo, mode: 'local', url: '' }, { personaId: 'theo', step: 'persona' }, ['moss'])
const mImani = job(m, 'persona', 0, 3, null, { personaId: 'imani', step: 'persona' }, [], ['Opened the invitation', 'Looks for what to do on Thursday'])
const dry = add(m, mRead, 'Code analysis', 'bug', { title: 'Reminders stop after a restart', detail: 'They are kept in memory.', suggestion: 'Store the next reminder with the plant.', severity: 'high', effort: 'M' })
add(m, mRead, 'Code analysis', 'ux', { title: 'Watering days cannot be changed', detail: '', suggestion: 'Let people move a day.', severity: 'medium', effort: 'S' })
prove(dry, mRead, 'blocked', 'most', 'No reminder came after a restart.'); findings.setStatus(dry, 'accepted')
ask(m, mIndex, 'github', '#8', 'feature', 3, 'Add a photo to the diary', 'So I can see how it grew.')
trip(m, moss, { index: done(mIndex), changed: { ...done(), answer: 'Yes' }, analyse: done(mRead), document: done(mDoc), plan: done(mPlan), persona: { status: 'running', runs: [mImani], round: 1 } }, 32)

// ---- Loopstitch: an early product, so the missing core comes first
const sam = person('sam', 'Sam', 'Knits on the train', 'Pick up a scarf where they stopped yesterday', 'mobile'), l = 'loopstitch', early = suggest({ ...suits, early: true }).workflow
project(l, 'Loopstitch', 3, [sam], '<rect width="64" height="64" rx="16" fill="#6b3fa0"/><path d="M14 20l9 12 9-12 9 12 9-12M14 34l9 12 9-12 9 12 9-12" stroke="#f3b6cb" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
const lIndex = job(l, 'index', 1500, .1, index(l, 47, ['React', 'Vite']))
const lRead = job(l, 'analyse', 1490, 5, { oneLiner: 'Keeps your place in a knitting pattern.', surface: 'web', idea: { promise: 'You always know which row you are on', basis: 'README' }, core: [core('Show a pattern', 'working', ''), core('Count rows', 'working', ''), core('Remember your place', 'missing', ''), core('Add your own pattern', 'missing', ''), core('Work without a network', 'partial', '')], stage: 'prototype', stageWhy: 'One pattern, and nothing is saved.', audience: ['Knitters'], features: [feature('Pattern', 'working'), feature('Row counter', 'working'), feature('Saving', 'stub'), feature('Own patterns', 'stub')], architecture: 'One page.', strengths: ['Easy to read'], risks: [], readiness: { score: 22, reason: '', blockers: [] }, category: 'Knitting', personas: [sam] })
const lDoc = job(l, 'document', 1486, 2, { description: '', markdown: '# Loopstitch\n\nKeeps your place in a pattern.', openQuestions: [], savedTo: '' })
const lSam = job(l, 'persona', 1480, 4, { outcome: 'gave up', story: 'I closed the page and my row was gone.', wouldReturn: false, wouldPay: 'If it remembers.', complaints: [], liked: ['The big button'], steps: [step('Opened my scarf', 'Row 24 of 80', 1)], persona: sam, mode: 'local', url: '' }, { personaId: 'sam', step: 'persona' }, ['loop'])
const lRivals = job(l, 'competitors', 1470, 6, { market: '', competitors: [rival('Rowkeeper', 'A row counter', 'Free'), rival('Purlpad', 'Patterns to buy', '€3 each')], tableStakes: [], gaps: [], advantage: '' })
const place = findings.add(l, lSam, [{ source: 'Missing core features', kind: 'feature', title: 'Remember the row you are on', detail: 'The idea does not work without it.', evidence: '', suggestion: 'Save the row in the browser after each press.', severity: 'high', effort: 'S', core: true }])[0]
const own = findings.add(l, lSam, [{ source: 'Missing core features', kind: 'feature', title: 'Add your own pattern', detail: 'People knit what they like.', evidence: '', suggestion: 'Paste the text of a pattern and split it into rows.', severity: 'high', effort: 'L', core: true }])[0]
const lCore = job(l, 'core', 1460, 4, { summary: 'It shows a pattern, but forgets you.', complete: [{ step: 'Open a pattern', state: 'working' }, { step: 'Come back tomorrow', state: 'missing' }], features: [{ id: place, title: 'Remember the row you are on', lets: '', why: '', state: 'missing', basis: 'stated', evidence: '', smallest: 'Save the row in the browser', done: ['The row is there after a reload'], first: true, effort: 'S' }, { id: own, title: 'Add your own pattern', lets: '', why: '', state: 'missing', basis: 'stated', evidence: '', smallest: 'Paste text', done: ['A pasted pattern can be knitted'], first: false, effort: 'L' }], wait: [], aside: 0 }, { step: 'core' })
const lPlan = job(l, 'plan', 1455, 3, { goal: 'One scarf from start to end', positioning: '', firstUsers: '', phases: [{ name: 'Keep the place', outcome: '', tasks: [{ title: 'Save the row', detail: '', done: '', priority: 'high', effort: 'S' }] }, { name: 'Your own patterns', outcome: '', tasks: [{ title: 'Paste a pattern', detail: '', done: '', priority: 'high', effort: 'L' }] }], notNow: [], risks: [], markdown: '# Build plan', savedTo: '' })
findings.setStatus(place, 'accepted'); findings.setStatus(own, 'accepted')
plan(own, lCore, { approach: 'A page where you paste a pattern. Each line becomes a row that can be corrected.', steps: ['Add the page', 'Split the text into rows', 'Store patterns in the browser'], accept: ['A pasted pattern can be knitted from start to end'], files: ['src/Add.tsx', 'src/patterns.ts'], size: 'L', touches: ['data'], ok: null, why: 'It is a large job and changes stored data' })
trip(l, early, { index: done(lIndex), changed: { ...done(), answer: 'Yes' }, analyse: done(lRead), document: done(lDoc), persona: done(lSam), competitors: done(lRivals), core: done(lCore), plan: done(lPlan) }, 1500, false)
db.close()

const quit = () => { server.close(); rmSync(dir, { recursive: true, force: true }); process.exit(0) }
process.on('SIGINT', quit); process.on('SIGTERM', quit)
server.on('error', e => { console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `Port ${PORT} is in use. Choose another: FACTORY_PORT=4410 npm run demo` : e); process.exit(1) })
server.listen(PORT, '127.0.0.1', () => console.log(`Wurstcase, with made-up projects: http://localhost:${PORT}\nNo agent runs here. Ctrl+C ends the demo and removes it.`))
