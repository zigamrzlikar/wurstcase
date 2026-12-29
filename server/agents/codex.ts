/** Runs jobs with OpenAI's Codex, as you installed it and with the sign-in it already has. */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { executable, HOME, locate } from '../config.ts'
import { stopTool } from '../process-tree.ts'
import { EFFORTS, type Model } from './crew.ts'
import { AgentError, say, SECRET_FILES, type Agent, type AgentJob } from './shared.ts'
import type { Account, Usage } from '../types.ts'

/** Codex counts no money for a plan, so a job that never ends is stopped by the clock. */
const LONGEST = 45 * 60_000

/** Codex wants every field to be there. One that may be missing becomes one that may be null. */
export function strict(s: any): any {
  if (Array.isArray(s)) return s.map(strict)
  if (!s || typeof s !== 'object') return s
  const out: any = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'enum' || k === 'required' ? v : strict(v)]))
  if (s.type === 'object' && s.properties) {
    const must = new Set(s.required ?? [])
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, must.has(k) ? strict(v) : { anyOf: [strict(v), { type: 'null' }] }]))
    out.required = Object.keys(s.properties); out.additionalProperties = false
  }
  return out
}
/** Takes those nulls out again, so a job sees what it asked for. */
export function loose(v: any, s: any): any {
  if (Array.isArray(v)) return v.map(x => loose(x, s?.items))
  if (!v || typeof v !== 'object' || !s?.properties) return v
  const must = new Set(s.required ?? [])
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== null || must.has(k)).map(([k, x]) => [k, loose(x, s.properties[k])]))
}

/** JSON strings, lists and booleans mean the same in TOML; a table is written with = signs. */
const toml = (v: unknown): string => Array.isArray(v) ? `[${v.map(toml).join(',')}]` : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}=${toml(x)}`).join(',')}}` : JSON.stringify(v)

export function codexArgs(job: Pick<AgentJob, 'system' | 'addDirs' | 'tools' | 'mcp' | 'cwd'>, opts: { model?: string; effort?: string; schemaFile: string; keep?: boolean }) {
  const reads = job.tools.some(t => ['Read', 'Grep', 'Glob'].includes(t)), writes = job.tools.includes('Edit') || job.tools.includes('Write')
  const config: Record<string, unknown> = {
    approval_policy: 'never', ...(opts.effort && { model_reasoning_effort: opts.effort }), developer_instructions: job.system, project_doc_max_bytes: 0,
    web_search: job.tools.includes('WebSearch') || job.tools.includes('WebFetch') ? 'live' : 'disabled',
    // Codex reads files with commands. They see the project and the system's own programs, no network, and no secrets.
    default_permissions: 'factory',
    'permissions.factory.filesystem': { glob_scan_max_depth: 8, ':minimal': 'read', ':workspace_roots': { '.': writes ? 'write' : 'read', '.git': 'read', ...Object.fromEntries(SECRET_FILES.map(f => [`**/${f}`, 'deny'])) } },
    'permissions.factory.network.enabled': false,
    ...(job.addDirs?.length && { 'permissions.factory.workspace_roots': Object.fromEntries(job.addDirs.map(d => [d, true])) }),
    'shell_environment_policy.inherit': 'core',
    'features.shell_tool': reads || writes, 'features.unified_exec': reads || writes,
    // Nothing of your own set-up comes along: no apps, plugins, hooks, skills or helpers.
    'features.apps': false, 'features.plugins': false, 'features.hooks': false, 'features.memories': false, 'agents.enabled': false, 'skills.include_instructions': false, 'skills.bundled.enabled': false,
    ...(job.mcp && { [`mcp_servers.${job.mcp.name}`]: { command: job.mcp.command, args: job.mcp.args, env: job.mcp.env ?? {}, default_tools_approval_mode: 'approve' } }),
  }
  return ['exec', '--json', ...(opts.keep ? [] : ['--ephemeral']), ...(opts.model ? ['-m', opts.model] : []), '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '-C', job.cwd, '--output-schema', opts.schemaFile,
    ...Object.entries(config).flatMap(([k, v]) => ['-c', `${k}=${toml(v)}`]), '-']
}

const describe = (i: any): string | null => {
  if (i.type === 'command_execution') return `run ${String(i.command).replace(/^\S*sh -l?c /, '').replace(/^(['"])(.*)\1$/s, '$2').slice(0, 200)}`
  if (i.type === 'mcp_tool_call') { const a = i.arguments ?? {}; return `${i.tool} ${String(a.path ?? a.url ?? a.element ?? a.text ?? a.query ?? '').slice(0, 200)}`.trim() }
  if (i.type === 'web_search') return `WebSearch ${String(i.query ?? '').slice(0, 200)}`
  if (i.type === 'file_change') return `Edit ${(i.changes ?? []).map((c: any) => c.path).join(', ').slice(0, 200)}`
  return null
}

const run: Agent['run'] = async (bin, job, { crew, keep }) => {
  if (job.signal.aborted) throw new AgentError('Cancelled', 0)
  const dir = mkdtempSync(join(tmpdir(), 'factory-codex-')), schemaFile = join(dir, 'answer.json')
  writeFileSync(schemaFile, JSON.stringify(strict(job.schema)))
  return new Promise<{ output: any; cost: number }>((resolve, reject) => {
    const child = spawn(...executable(bin, codexArgs(job, { ...crew, schemaFile, keep: !!keep })), { cwd: job.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let last = '', stderr = '', failed = '', late = false
    const stop = () => stopTool(child)
    const clock = setTimeout(() => { late = true; stop() }, LONGEST)
    job.signal.addEventListener('abort', stop, { once: true })
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-2000) })
    child.stdin.on('error', () => {})
    child.stdin.end(job.prompt)
    createInterface({ input: child.stdout }).on('line', line => {
      let m: any; try { m = JSON.parse(line) } catch { return }
      if (m.type === 'thread.started' && typeof m.thread_id === 'string') keep?.opened(m.thread_id)
      if (m.type === 'item.started' || (m.type === 'item.completed' && m.item?.type === 'file_change')) { const s = describe(m.item); if (s) job.onEvent('step', s) }
      if (m.type === 'item.completed' && m.item?.type === 'web_search' && m.item.query) job.onEvent('step', describe(m.item)!)
      if (m.type === 'item.completed' && m.item?.type === 'agent_message') { if (last) job.onEvent('note', last); last = String(m.item.text ?? '').trim() }
      if (m.type === 'turn.failed' || m.type === 'error') failed = String(m.error?.message ?? m.message ?? '') || failed
      if (m.type === 'turn.completed') failed = ''
    })
    child.on('error', e => { clearTimeout(clock); rmSync(dir, { recursive: true, force: true }); reject(new AgentError(`Could not start Codex at ${bin}: ${e.message}`, 0)) })
    child.on('close', code => {
      clearTimeout(clock); job.signal.removeEventListener('abort', stop); rmSync(dir, { recursive: true, force: true })
      if (job.signal.aborted) return reject(new AgentError('Cancelled', 0))
      if (late) return reject(new AgentError(`Stopped after ${LONGEST / 60_000} minutes without an answer. Run it again.`, 0))
      if (code === 0 && !failed) try { return resolve({ output: loose(JSON.parse(last), job.schema), cost: 0 }) } catch { return reject(new AgentError('Codex ended without an answer in the form that was asked for. Run it again.', 0)) }
      reject(new AgentError(failed || stderr.trim() || `Codex ended with code ${code} and no result`, 0))
    })
  })
}

/** One picture from Codex's own image tool, on your ChatGPT plan. It saves what it makes in a folder named after the conversation, and does not say so in its answer. */
export async function codexPicture(bin: string, o: { prompt: string; images: string[]; cwd: string; signal: AbortSignal }): Promise<Buffer> {
  if (o.signal.aborted) throw new AgentError('Cancelled', 0)
  const dir = mkdtempSync(join(tmpdir(), 'factory-codex-')), schemaFile = join(dir, 'answer.json')
  writeFileSync(schemaFile, JSON.stringify(strict({ type: 'object', properties: { made: { type: 'boolean' }, why: { type: 'string', description: 'Why there is no picture. Empty if there is one' } }, required: ['made', 'why'] })))
  const [exec, ...rest] = codexArgs({ system: 'You make one picture with your image generation tool, as you are told, and nothing else. Call the tool once, with the attached images as references.', tools: [], cwd: o.cwd }, { schemaFile, effort: 'low' })
  const args = [exec, ...o.images.flatMap(f => ['-i', f]), '-c', 'features.image_generation=true', ...rest]
  let id = '', last = '', failed = '', stderr = '', late = false
  try {
    const code = await new Promise<number | null>((done, fail) => {
      const child = spawn(...executable(bin, args), { cwd: o.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }), stop = () => stopTool(child), clock = setTimeout(() => { late = true; stop() }, 10 * 60_000)
      const over = () => { clearTimeout(clock); o.signal.removeEventListener('abort', stop) }
      o.signal.addEventListener('abort', stop, { once: true })
      child.stderr.on('data', d => { stderr = (stderr + d).slice(-1000) }); child.stdin.on('error', () => {}); child.stdin.end(o.prompt)
      createInterface({ input: child.stdout }).on('line', line => {
        let m: any; try { m = JSON.parse(line) } catch { return }
        if (m.type === 'thread.started') id = String(m.thread_id ?? '')
        if (m.type === 'item.completed' && m.item?.type === 'agent_message') last = String(m.item.text ?? '')
        if (m.type === 'turn.failed' || m.type === 'error') failed = String(m.error?.message ?? m.message ?? '') || failed
        if (m.type === 'turn.completed') failed = ''
      })
      child.on('error', e => { over(); fail(new AgentError(`Could not start Codex at ${bin}: ${e.message}`, 0)) })
      child.on('close', c => { over(); done(c) })
    })
    if (o.signal.aborted) throw new AgentError('Cancelled', 0)
    const made = /^[\w-]+$/.test(id) ? join(process.env.CODEX_HOME || join(HOME, '.codex'), 'generated_images', id) : ''
    if (made && existsSync(made)) {
      const file = readdirSync(made).filter(f => f.endsWith('.png')).at(-1), data = file && readFileSync(join(made, file))
      // Made for the factory alone, which keeps its own copy.
      rmSync(made, { recursive: true, force: true })
      if (data) return data
    }
    let why = ''; try { why = String(JSON.parse(last).why ?? '') } catch { /* it said nothing useful */ }
    throw new AgentError(late ? 'Codex took longer than 10 minutes' : failed || why || (code ? stderr.trim() : '') || 'Codex made no picture', 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

/** What `codex login status` says. A key in the environment is used before the subscription. */
export function codexAccount(said: string, env: NodeJS.ProcessEnv = process.env): Account {
  if (env.CODEX_API_KEY || /using an? api key/i.test(said)) return { state: 'ready', billing: 'api', plan: null }
  if (/not logged in/i.test(said)) return { state: 'signed-out', billing: null, plan: null }
  return /using chatgpt/i.test(said) ? { state: 'ready', billing: 'subscription', plan: 'ChatGPT' } : { state: 'unknown', billing: null, plan: null }
}

/** Sorts the limits by how long they last, because plans differ in which ones they have. */
export function codexUsage(r: any, now = Date.now()): Usage | null {
  const windows = [r?.rateLimits?.primary, r?.rateLimits?.secondary].filter(w => w && Number.isFinite(w.usedPercent))
  if (!windows.length) return null
  const long = windows.find(w => w.windowDurationMins >= 1440), short = windows.find(w => w.windowDurationMins < 1440)
  return { fiveHour: short ? short.usedPercent / 100 : null, sevenDay: long ? long.usedPercent / 100 : null, sevenDayResetsAt: long?.resetsAt ?? null, at: now }
}
/** Asks Codex one thing, the way its own apps do. Null when it gives no answer. */
const ask = (bin: string, method: string, params: object = {}) => new Promise<any>(resolve => {
  const child = spawn(...executable(bin, ['app-server']), { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }), send = (m: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`)
  const done = (r: any) => { clearTimeout(clock); stopTool(child); resolve(r) }, clock = setTimeout(() => done(null), 15_000)
  child.on('error', () => done(null)); child.on('close', () => done(null)); child.stdin.on('error', () => {})
  createInterface({ input: child.stdout }).on('line', line => {
    let m: any; try { m = JSON.parse(line) } catch { return }
    if (m.id === 1) { send({ method: 'initialized' }); send({ id: 2, method, params }) }
    if (m.id === 2) done(m.result ?? null)
  })
  send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'wurstcase', version: '0.1' } } })
})
const usage = async (bin: string) => codexUsage(await ask(bin, 'account/rateLimits/read'))
/** The models your plan can use, as Codex lists them. */
export const codexModels = (r: any): Model[] => (Array.isArray(r?.data) ? r.data : []).filter((m: any) => m?.id && !m.hidden).map((m: any) => ({
  id: String(m.id), label: String(m.displayName || m.id), hint: String(m.description ?? ''), usual: m.defaultReasoningEffort ?? null, ...(m.isDefault && { first: true }),
  efforts: (m.supportedReasoningEfforts ?? []).map((e: any) => String(e?.reasoningEffort ?? e)).filter((e: string) => EFFORTS.includes(e)),
}))
const models = async (bin: string) => codexModels(await ask(bin, 'model/list'))

export const codex: Agent = {
  id: 'codex', label: 'Codex',
  find: () => process.env.FACTORY_CODEX ?? locate('codex'),
  account: async bin => codexAccount((await say(bin, ['login', 'status'])).out),
  run, usage, models,
  install: 'Get it at https://developers.openai.com/codex/cli, then come back.',
  signIn: 'Run "codex login" in a terminal and sign in there.',
}
