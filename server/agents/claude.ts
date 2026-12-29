/** Runs jobs with Claude Code, as you installed it and with the sign-in it already has. */
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { executable, locate } from '../config.ts'
import { stopTool } from '../process-tree.ts'
import { settings } from '../db.ts'
import { AgentError, say, SECRET_FILES, wishes, type Agent, type AgentJob } from './shared.ts'
import { CLAUDE_MODELS } from './crew.ts'
import type { Account } from '../types.ts'

export function agentArgs(job: Pick<AgentJob, 'system' | 'addDirs' | 'tools' | 'mcp' | 'schema'>, opts: { model: string; effort?: string; maxCost: number; session?: string; name?: string }) {
  return [
    '-p', '--output-format', 'stream-json', '--verbose', ...(opts.session ? ['--session-id', opts.session, ...(opts.name ? ['--name', opts.name] : [])] : ['--no-session-persistence']),
    // Restricted: no shell, no writes, no user hooks or settings, and reads stay inside the project folder.
    '--restricted', '--strict-mcp-config', '--setting-sources', '', '--permission-mode', 'dontAsk',
    '--settings', JSON.stringify({ permissions: { deny: SECRET_FILES.flatMap(f => [`Read(**/${f})`, `Edit(**/${f})`]) } }),
    '--model', opts.model, ...(opts.effort ? ['--effort', opts.effort] : []), '--max-budget-usd', String(opts.maxCost),
    '--system-prompt', job.system,
    '--json-schema', JSON.stringify(job.schema),
    '--tools', job.tools.join(','),
    '--allowedTools', [...job.tools, ...(job.mcp ? [`mcp__${job.mcp.name}`] : [])].join(','),
    ...(job.mcp ? ['--mcp-config', JSON.stringify({ mcpServers: { [job.mcp.name]: { command: job.mcp.command, args: job.mcp.args, env: job.mcp.env ?? {} } } })] : []),
    ...(job.addDirs?.length ? ['--add-dir', ...job.addDirs] : []),
  ]
}

const describe = (name: string, input: any): string => {
  const tool = name.replace(/^mcp__[^_]+__/, '')
  const arg = input?.file_path ?? input?.pattern ?? input?.query ?? input?.url ?? input?.path ?? input?.element ?? input?.text ?? ''
  return `${tool} ${String(arg).slice(0, 200)}`.trim()
}

/** What `claude auth status` says. A key in the environment is used before the subscription, so it decides who pays. */
export function claudeAccount(said: string): Account {
  let o: any; try { o = JSON.parse(said.slice(said.indexOf('{'), said.lastIndexOf('}') + 1)) } catch { return { state: 'unknown', billing: null, plan: null } }
  if (!o.loggedIn && !o.apiKeySource) return { state: 'signed-out', billing: null, plan: null }
  const own = !o.apiKeySource && (o.apiProvider ?? 'firstParty') === 'firstParty' && ['claude.ai', 'oauth_token'].includes(o.authMethod)
  return { state: 'ready', billing: own ? 'subscription' : 'api', plan: own ? o.subscriptionType ?? null : null }
}

const run: Agent['run'] = async (bin, job, { crew, maxCost, keep }) => {
  if (job.signal.aborted) throw new AgentError('Cancelled', 0)
  const { set } = wishes.getStore() ?? {}, session = keep && randomUUID()
  return new Promise((resolve, reject) => {
    const child = spawn(...executable(bin, agentArgs(job, { ...crew, maxCost, session, name: keep?.name })), { cwd: job.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
    let result: any = null, stderr = '', cost = 0
    const stop = () => stopTool(child)
    job.signal.addEventListener('abort', stop, { once: true })
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-2000) })
    child.stdin.on('error', () => {})
    child.stdin.end(job.prompt)
    createInterface({ input: child.stdout }).on('line', line => {
      let m: any; try { m = JSON.parse(line) } catch { return }
      if (m.type === 'assistant') for (const c of m.message?.content ?? []) {
        if (c.type === 'text' && c.text.trim()) job.onEvent('note', c.text.trim())
        if (c.type === 'tool_use' && c.name !== 'StructuredOutput') job.onEvent('step', describe(c.name, c.input))
      }
      if (m.type === 'system' && m.subtype === 'init' && session) keep!.opened(session)
      if (m.type === 'system' && m.subtype === 'permission_denied') job.onEvent('blocked', m.message ?? `${m.tool_name} was refused`)
      if (m.type === 'rate_limit_event') {
        const w = m.rate_limit_info?.unifiedWindows
        if (w) void settings.setUsage({ fiveHour: w.five_hour?.utilization ?? null, sevenDay: w.seven_day?.utilization ?? null, sevenDayResetsAt: w.seven_day?.resetsAt ?? null, at: Date.now() }, 'claude').catch(() => {})
      }
      if (m.type === 'result') { result = m; cost = m.total_cost_usd ?? 0 }
    })
    child.on('error', e => reject(new AgentError(`Could not start Claude Code at ${bin}: ${e.message}`, 0)))
    child.on('close', code => {
      job.signal.removeEventListener('abort', stop)
      if (job.signal.aborted) return reject(new AgentError('Cancelled', cost))
      if (result?.structured_output) return resolve({ output: result.structured_output, cost })
      const why = result?.subtype === 'error_max_budget_usd' ? `Reached the ${maxCost} USD cap for one run. Raise it in ${Number(set?.maxCost) ? 'the set-up of this step' : 'Settings'} or run again.`
        : result?.errors?.join('; ') || result?.result || stderr.trim() || `Claude ended with code ${code} and no result`
      reject(new AgentError(why, cost))
    })
  })
}

export const claude: Agent = {
  id: 'claude', label: 'Claude Code',
  find: () => process.env.FACTORY_CLAUDE ?? locate('claude'),
  account: async bin => claudeAccount((await say(bin, ['auth', 'status'])).out),
  run, models: async () => CLAUDE_MODELS,
  install: 'Get it at https://claude.com/claude-code, then come back.',
  signIn: 'Run "claude" in a terminal and sign in there.',
}
